import type { ResizeSettings, Size } from './types';

export const LIMITS = {
  minDimension: 1,
  maxDimension: 20000,
  minPercent: 1,
  maxPercent: 1000,
  sliderMaxPercent: 300,
  minQuality: 10,
  maxQuality: 100,
  maxFileBytesWarn: 50 * 1024 * 1024,
} as const;

export const DEFAULT_SETTINGS: ResizeSettings = {
  mode: 'percent',
  width: 1200,
  height: 800,
  lockAspect: true,
  lastEdited: 'width',
  percent: 50,
  quality: 92,
  presetId: null,
  outputFormat: 'original',
};

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampDimension(value: number): number {
  return Math.round(clamp(value, LIMITS.minDimension, LIMITS.maxDimension));
}

export function clampPercent(value: number): number {
  return Math.round(clamp(value, LIMITS.minPercent, LIMITS.maxPercent));
}

export function clampQuality(value: number): number {
  return Math.round(clamp(value, LIMITS.minQuality, LIMITS.maxQuality));
}

/**
 * Итоговый размер одного изображения.
 * В режиме «Пиксели» с включёнными пропорциями вторая сторона считается от
 * исходных пропорций конкретного файла; приоритет у последнего изменённого поля.
 */
export function computeOutputSize(srcWidth: number, srcHeight: number, settings: ResizeSettings): Size {
  const sw = Math.max(1, Math.round(srcWidth));
  const sh = Math.max(1, Math.round(srcHeight));
  const maxDim = LIMITS.maxDimension;

  if (settings.mode === 'percent') {
    let factor = clampPercent(settings.percent) / 100;
    factor = Math.min(factor, maxDim / sw, maxDim / sh);
    const width = clampDimension(sw * factor);
    const height = clampDimension(sh * factor);
    return { width, height };
  }

  if (!settings.lockAspect) {
    return { width: clampDimension(settings.width), height: clampDimension(settings.height) };
  }

  if (settings.lastEdited === 'height') {
    let height = clampDimension(settings.height);
    let width = Math.max(1, Math.round((height * sw) / sh));
    if (width > maxDim) {
      width = maxDim;
      height = clampDimension((width * sh) / sw);
    }
    return { width, height };
  }

  let width = clampDimension(settings.width);
  let height = Math.max(1, Math.round((width * sh) / sw));
  if (height > maxDim) {
    height = maxDim;
    width = clampDimension((height * sw) / sh);
  }
  return { width, height };
}

/** Пересчитывает partner-сторону по пропорциям файла (для UI при вводе и смене пропорций). */
export function linkedCounterpart(
  srcWidth: number,
  srcHeight: number,
  edited: 'width' | 'height',
  value: number
): number {
  const sw = Math.max(1, srcWidth);
  const sh = Math.max(1, srcHeight);
  if (edited === 'width') {
    return clampDimension((clampDimension(value) * sh) / sw);
  }
  return clampDimension((clampDimension(value) * sw) / sh);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 Б';
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0).replace('.', ',')} КБ`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 1 : 0).replace('.', ',')} МБ`;
  const gb = mb / 1024;
  return `${gb.toFixed(2).replace('.', ',')} ГБ`;
}

export function formatDimensions(width: number, height: number): string {
  return `${width}×${height}`;
}
