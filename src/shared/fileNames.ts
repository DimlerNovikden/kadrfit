/**
 * Проверка и генерация безопасных имён файлов (Windows + POSIX).
 * Используется в main-процессе (IPC) и в renderer (имя результата).
 */

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const INVALID_NAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/;

export const MAX_FILE_NAME_LENGTH = 200;

/** Возвращает причину отказа или null, если имя безопасно как базовое имя файла. */
export function validateFileName(name: unknown): string | null {
  if (typeof name !== 'string') return 'имя файла не строка';
  if (!name) return 'пустое имя файла';
  if (name.length > MAX_FILE_NAME_LENGTH) return 'слишком длинное имя файла';
  if (name === '.' || name === '..') return 'недопустимое имя файла';
  if (name.includes('/') || name.includes('\\')) return 'имя содержит разделитель пути';
  if (INVALID_NAME_CHARS.test(name)) return 'имя содержит недопустимые символы';
  if (name.endsWith(' ') || name.endsWith('.')) return 'имя заканчивается пробелом или точкой';
  const base = name.split('.')[0];
  if (RESERVED.test(base)) return 'зарезервированное имя Windows';
  return null;
}

/** Обезвреживает основу имени для результата (расширение добавляется отдельно). */
export function sanitizeBaseName(base: string): string {
  let out = String(base || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^[. ]+/, '')
    .replace(/[. ]+$/g, '')
    .trim();
  if (!out) out = 'image';
  if (RESERVED.test(out)) out = `_${out}`;
  if (out.length > 100) out = out.slice(0, 100).replace(/[. ]+$/g, '');
  return out || 'image';
}

/** Строит имя результата: основа_ШxВ.ext (для GIF — .png). */
export function buildOutputFileName(
  originalName: string,
  width: number,
  height: number,
  outputExt: string
): string {
  const clean = String(originalName || 'image');
  const lastDot = clean.lastIndexOf('.');
  const rawBase = lastDot > 0 ? clean.slice(0, lastDot) : clean;
  const base = sanitizeBaseName(rawBase);
  const ext = String(outputExt || 'png').replace(/^\./, '').toLowerCase() || 'png';
  return `${base}_${width}x${height}.${ext}`;
}

/** Подбирает свободное имя: имя.ext -> имя (1).ext -> имя (2).ext ... */
export function uniqueFileName(fileName: string, exists: (name: string) => boolean): string {
  if (!exists(fileName)) return fileName;
  const lastDot = fileName.lastIndexOf('.');
  const base = lastDot > 0 ? fileName.slice(0, lastDot) : fileName;
  const ext = lastDot > 0 ? fileName.slice(lastDot) : '';
  for (let n = 1; n < 10000; n += 1) {
    const candidate = `${base} (${n})${ext}`;
    if (!exists(candidate)) return candidate;
  }
  throw new Error('Не удалось подобрать уникальное имя файла');
}
