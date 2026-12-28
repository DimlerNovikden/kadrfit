import type { DetectedFormat, OutputFormatChoice, TargetFormat } from './types';

export const MAX_FILE_BYTES_WARN = 50 * 1024 * 1024;

export const ACCEPT_ATTR =
  '.png,.jpg,.jpeg,.webp,.bmp,.gif,image/png,image/jpeg,image/webp,image/bmp,image/gif';

export const OUTPUT_FORMAT_OPTIONS: { value: OutputFormatChoice; label: string }[] = [
  { value: 'original', label: 'Как в исходном' },
  { value: 'png', label: 'PNG' },
  { value: 'jpeg', label: 'JPEG' },
  { value: 'webp', label: 'WebP' },
  { value: 'bmp', label: 'BMP' },
];

const BY_EXT: Record<string, DetectedFormat> = {
  png: {
    kind: 'png', inputMime: 'image/png', outputMime: 'image/png', outputExt: 'png',
    label: 'PNG', lossy: false,
  },
  jpg: {
    kind: 'jpeg', inputMime: 'image/jpeg', outputMime: 'image/jpeg', outputExt: 'jpg',
    label: 'JPEG', lossy: true,
  },
  jpeg: {
    kind: 'jpeg', inputMime: 'image/jpeg', outputMime: 'image/jpeg', outputExt: 'jpg',
    label: 'JPEG', lossy: true,
  },
  webp: {
    kind: 'webp', inputMime: 'image/webp', outputMime: 'image/webp', outputExt: 'webp',
    label: 'WebP', lossy: true,
  },
  bmp: {
    kind: 'bmp', inputMime: 'image/bmp', outputMime: 'image/bmp', outputExt: 'bmp',
    label: 'BMP', lossy: false,
  },
  // GIF сохраняется как GIF (анимация сохраняется); при конвертации берётся первый кадр.
  gif: {
    kind: 'gif', inputMime: 'image/gif', outputMime: 'image/gif', outputExt: 'gif',
    label: 'GIF', lossy: false,
  },
};

const BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/gif': 'gif',
};

/** Определяет формат по расширению (основной способ) или MIME-типу. */
export function detectFormat(fileName: string, mime = ''): DetectedFormat | null {
  const name = String(fileName || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1) : '';
  if (ext && BY_EXT[ext]) return { ...BY_EXT[ext] };
  const byMimeKey = BY_MIME[String(mime || '').toLowerCase()];
  if (byMimeKey) return { ...BY_EXT[byMimeKey] };
  return null;
}

/** Итоговый формат для файла с учётом выбранного режима конвертации. */
export function resolveTargetFormat(
  source: DetectedFormat,
  choice: OutputFormatChoice
): TargetFormat {
  switch (choice) {
    case 'png':
      return { mime: 'image/png', ext: 'png', lossy: false };
    case 'jpeg':
      return { mime: 'image/jpeg', ext: 'jpg', lossy: true };
    case 'webp':
      return { mime: 'image/webp', ext: 'webp', lossy: true };
    case 'bmp':
      return { mime: 'image/bmp', ext: 'bmp', lossy: false };
    case 'original':
    default:
      return { mime: source.outputMime, ext: source.outputExt, lossy: source.lossy };
  }
}

export function fileKey(file: { name: string; size: number; lastModified: number }): string {
  return `${file.name}|${file.size}|${file.lastModified}`;
}
