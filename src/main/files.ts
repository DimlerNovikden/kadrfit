import fs from 'node:fs';
import path from 'node:path';
import { validateFileName, uniqueFileName } from '../shared/fileNames';
import type {
  SaveErrorInfo,
  SaveManyRequest,
  SaveManyResponse,
  SavedFileInfo,
} from '../shared/ipc';

export const MAX_FILE_BYTES = 512 * 1024 * 1024; // 512 МБ на один результат
export const MAX_FILES_PER_REQUEST = 1000;

interface PreparedFile {
  index: number;
  fileName: string;
  data: Buffer;
}

/** Проверяет запрос на сохранение и отделяет валидные файлы от ошибочных. */
export function prepareSaveRequest(
  request: unknown
): { dir: string; files: PreparedFile[]; errors: SaveErrorInfo[] } | { fatal: string } {
  if (!request || typeof request !== 'object') return { fatal: 'Некорректный запрос сохранения' };
  const req = request as Partial<SaveManyRequest>;
  if (typeof req.dir !== 'string' || !req.dir.trim()) return { fatal: 'Не указана папка сохранения' };
  if (!path.isAbsolute(req.dir)) return { fatal: 'Папка сохранения должна быть абсолютным путём' };
  let stat: fs.Stats;
  try {
    stat = fs.statSync(req.dir);
  } catch {
    return { fatal: 'Папка сохранения не найдена' };
  }
  if (!stat.isDirectory()) return { fatal: 'Выбранный путь не является папкой' };
  if (!Array.isArray(req.files) || req.files.length === 0) {
    return { fatal: 'Список файлов пуст' };
  }
  if (req.files.length > MAX_FILES_PER_REQUEST) {
    return { fatal: `Слишком много файлов за один раз (максимум ${MAX_FILES_PER_REQUEST})` };
  }
  const files: PreparedFile[] = [];
  const errors: SaveErrorInfo[] = [];
  req.files.forEach((item, index) => {
    if (!item || typeof item !== 'object') {
      errors.push({ index, fileName: '', message: 'Некорректная запись файла' });
      return;
    }
    const fileName = typeof item.fileName === 'string' ? item.fileName : '';
    const nameError = validateFileName(fileName);
    if (nameError) {
      errors.push({ index, fileName, message: `Недопустимое имя файла: ${nameError}` });
      return;
    }
    const raw = item.data as unknown;
    let buf: Buffer;
    if (raw instanceof ArrayBuffer) {
      buf = Buffer.from(raw);
    } else if (ArrayBuffer.isView(raw)) {
      const view = raw as ArrayBufferView;
      buf = Buffer.from(view.buffer, view.byteOffset, view.byteLength);
    } else {
      errors.push({ index, fileName, message: 'Данные файла должны быть ArrayBuffer' });
      return;
    }
    if (buf.byteLength === 0) {
      errors.push({ index, fileName, message: 'Пустой файл' });
      return;
    }
    if (buf.byteLength > MAX_FILE_BYTES) {
      errors.push({ index, fileName, message: 'Файл слишком большой (лимит 512 МБ)' });
      return;
    }
    files.push({ index, fileName, data: buf });
  });
  return { dir: req.dir, files, errors };
}

/** Записывает файлы в папку, не перезаписывая существующие (атомарно через flag wx). */
export async function saveFilesToDir(
  dir: string,
  files: PreparedFile[]
): Promise<{ saved: SavedFileInfo[]; errors: SaveErrorInfo[] }> {
  const saved: SavedFileInfo[] = [];
  const errors: SaveErrorInfo[] = [];
  const exists = (name: string) => fs.existsSync(path.join(dir, name));
  for (const item of files) {
    let written = false;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 10000 && !written; attempt += 1) {
      let candidate: string;
      try {
        candidate = uniqueFileName(item.fileName, exists);
      } catch (exc) {
        lastError = exc;
        break;
      }
      const target = path.join(dir, candidate);
      try {
        await fs.promises.writeFile(target, item.data, { flag: 'wx' });
        saved.push({ index: item.index, fileName: candidate, path: target });
        written = true;
      } catch (exc) {
        const code = (exc as NodeJS.ErrnoException).code;
        if (code === 'EEXIST') {
          lastError = exc;
          continue;
        }
        lastError = exc;
        break;
      }
    }
    if (!written) {
      const message =
        lastError instanceof Error ? lastError.message : 'Не удалось записать файл';
      errors.push({
        index: item.index,
        fileName: item.fileName,
        message: `Ошибка записи: ${message}`,
      });
    }
  }
  return { saved, errors };
}

export async function handleSaveMany(request: unknown): Promise<SaveManyResponse> {
  const prepared = prepareSaveRequest(request);
  if ('fatal' in prepared) return { saved: [], errors: [], fatal: prepared.fatal };
  const { saved, errors } = await saveFilesToDir(prepared.dir, prepared.files);
  return { saved, errors: [...prepared.errors, ...errors] };
}
