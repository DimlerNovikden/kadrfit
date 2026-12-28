import { clampDimension, linkedCounterpart } from './resize';
import type { Size } from './types';

export interface Preset {
  id: string;
  label: string;
  detail: string;
  width: number;
  height?: number;
  lockAspect: boolean;
}

export const PRESETS: Preset[] = [
  { id: 'avatar-width', label: 'Аватар', detail: '400 px', width: 400, lockAspect: true },
  { id: 'article', label: 'Статья', detail: '1200 px', width: 1200, lockAspect: true },
  { id: 'background', label: 'Фон', detail: '1920 px', width: 1920, lockAspect: true },
  { id: 'print', label: 'Печать', detail: '1800 px', width: 1800, lockAspect: true },
  { id: 'avatar-square', label: 'Аватар', detail: '400×400', width: 400, height: 400, lockAspect: false },
  { id: 'cover', label: 'Обложка', detail: '1200×630', width: 1200, height: 630, lockAspect: false },
];

/** Применяет пресет: фиксированные задают обе стороны и выключают пропорции. */
export function applyPreset(preset: Preset, firstSource?: Size): Size {
  const width = clampDimension(preset.width);
  if (preset.height !== undefined) {
    return { width, height: clampDimension(preset.height) };
  }
  if (firstSource) {
    return { width, height: linkedCounterpart(firstSource.width, firstSource.height, 'width', width) };
  }
  // Без файлов вторая сторона — нейтральный плейсхолдер, пересчитается при добавлении файла.
  return { width, height: Math.max(1, Math.round((width * 2) / 3)) };
}
