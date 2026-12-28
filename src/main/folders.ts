import fs from 'node:fs';
import path from 'node:path';
import type { FolderImagePayload, FolderSkippedInfo } from '../shared/ipc';

export const FOLDER_MAX_FILES = 500;
export const FOLDER_MAX_TOTAL_BYTES = 512 * 1024 * 1024;
export const FOLDER_MAX_FILE_BYTES = 200 * 1024 * 1024;

const SUPPORTED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif']);

export interface FolderReadResult {
  files: FolderImagePayload[];
  skipped: FolderSkippedInfo[];
}

/**
 * Читает изображения поддерживаемых форматов из верхнего уровня папки.
 * Скрытые файлы, вложенные папки и неподдерживаемые типы пропускаются.
 */
export function readFolderImages(dir: string): FolderReadResult {
  if (typeof dir !== 'string' || !dir.trim() || !path.isAbsolute(dir)) {
    throw new Error('Некорректный путь к папке');
  }
  let st: fs.Stats;
  try {
    st = fs.statSync(dir);
  } catch {
    throw new Error('Папка не найдена');
  }
  if (!st.isDirectory()) throw new Error('Выбранный путь не является папкой');

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (exc) {
    const msg = exc instanceof Error ? exc.message : 'не удалось прочитать папку';
    throw new Error(`Не удалось прочитать папку: ${msg}`);
  }

  const candidates = entries
    .filter((e) => e.isFile() && !e.isSymbolicLink())
    .filter((e) => SUPPORTED_EXTENSIONS.has(path.extname(e.name).toLowerCase()))
    .map((e) => e.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const files: FolderImagePayload[] = [];
  const skipped: FolderSkippedInfo[] = [];
  let totalBytes = 0;

  for (const name of candidates) {
    if (files.length >= FOLDER_MAX_FILES) {
      skipped.push({ name, reason: `превышен лимит файлов (${FOLDER_MAX_FILES})` });
      continue;
    }
    const full = path.join(dir, name);
    let size: number;
    try {
      size = fs.statSync(full).size;
    } catch {
      skipped.push({ name, reason: 'не удалось прочитать файл' });
      continue;
    }
    if (size === 0) {
      skipped.push({ name, reason: 'файл пуст' });
      continue;
    }
    if (size > FOLDER_MAX_FILE_BYTES) {
      skipped.push({ name, reason: 'файл больше 200 МБ' });
      continue;
    }
    if (totalBytes + size > FOLDER_MAX_TOTAL_BYTES) {
      skipped.push({ name, reason: 'превышен общий лимит 512 МБ' });
      continue;
    }
    try {
      const buf = fs.readFileSync(full);
      const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
      files.push({ name, data, size });
      totalBytes += size;
    } catch {
      skipped.push({ name, reason: 'не удалось прочитать файл' });
    }
  }
  return { files, skipped };
}
