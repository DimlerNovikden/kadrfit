import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  LIMITS,
  clampDimension,
  clampPercent,
  clampQuality,
  computeOutputSize,
  formatBytes,
  linkedCounterpart,
} from '../../src/renderer/lib/resize';
import type { ResizeSettings } from '../../src/renderer/lib/types';

function pixels(overrides: Partial<ResizeSettings> = {}): ResizeSettings {
  return {
    ...DEFAULT_SETTINGS,
    mode: 'pixels',
    width: 800,
    height: 600,
    lockAspect: true,
    lastEdited: 'width',
    ...overrides,
  };
}

describe('computeOutputSize: проценты', () => {
  it('50% уменьшает вдвое', () => {
    const s = { ...DEFAULT_SETTINGS, mode: 'percent' as const, percent: 50 };
    expect(computeOutputSize(1600, 1200, s)).toEqual({ width: 800, height: 600 });
  });

  it('200% увеличивает вдвое', () => {
    const s = { ...DEFAULT_SETTINGS, mode: 'percent' as const, percent: 200 };
    expect(computeOutputSize(800, 600, s)).toEqual({ width: 1600, height: 1200 });
  });

  it('округляет нецелый результат', () => {
    const s = { ...DEFAULT_SETTINGS, mode: 'percent' as const, percent: 33 };
    expect(computeOutputSize(1001, 1001, s)).toEqual({ width: 330, height: 330 });
  });

  it('клампит процент в 1..1000 и следит за лимитом 20000', () => {
    expect(computeOutputSize(1000, 1000, { ...DEFAULT_SETTINGS, percent: 0 })).toEqual({
      width: 10,
      height: 10,
    });
    expect(computeOutputSize(1000, 1000, { ...DEFAULT_SETTINGS, percent: 5000 })).toEqual({
      width: 10000,
      height: 10000,
    });
    expect(computeOutputSize(5000, 5000, { ...DEFAULT_SETTINGS, percent: 1000 })).toEqual({
      width: 20000,
      height: 20000,
    });
    expect(computeOutputSize(100, 100, { ...DEFAULT_SETTINGS, percent: NaN })).toEqual({
      width: 1,
      height: 1,
    });
  });

  it('пропорционально ужимает экстремальный масштаб под 20000', () => {
    const s = { ...DEFAULT_SETTINGS, mode: 'percent' as const, percent: 1000 };
    expect(computeOutputSize(10000, 1000, s)).toEqual({ width: 20000, height: 2000 });
  });
});

describe('computeOutputSize: пиксели', () => {
  it('по ширине с пропорциями', () => {
    expect(computeOutputSize(1600, 1200, pixels({ width: 800 }))).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('по высоте с пропорциями', () => {
    expect(
      computeOutputSize(1600, 1200, pixels({ height: 600, lastEdited: 'height' }))
    ).toEqual({ width: 800, height: 600 });
  });

  it('учитывает пропорции каждого файла в пачке', () => {
    const s = pixels({ width: 800 });
    expect(computeOutputSize(1600, 1200, s)).toEqual({ width: 800, height: 600 });
    expect(computeOutputSize(1200, 1200, s)).toEqual({ width: 800, height: 800 });
  });

  it('без пропорций обе стороны независимы', () => {
    expect(
      computeOutputSize(1600, 1200, pixels({ width: 800, height: 800, lockAspect: false }))
    ).toEqual({ width: 800, height: 800 });
  });

  it('клампит значения и не даёт нулевых сторон', () => {
    expect(computeOutputSize(100, 100, pixels({ width: 0, height: -5, lockAspect: false }))).toEqual({
      width: 1,
      height: 1,
    });
    expect(computeOutputSize(100, 100, pixels({ width: 99999 }))).toEqual({
      width: 20000,
      height: 20000,
    });
  });

  it('при клампинге по высоте сохраняет пропорции', () => {
    expect(computeOutputSize(100, 100000, pixels({ width: 100 }))).toEqual({
      width: 20,
      height: 20000,
    });
  });
});

describe('вспомогательные функции', () => {
  it('clampDimension / clampPercent / clampQuality', () => {
    expect(clampDimension(0)).toBe(LIMITS.minDimension);
    expect(clampDimension(999999)).toBe(LIMITS.maxDimension);
    expect(clampDimension(12.6)).toBe(13);
    expect(clampPercent(0)).toBe(1);
    expect(clampPercent(1001)).toBe(1000);
    expect(clampQuality(5)).toBe(10);
    expect(clampQuality(101)).toBe(100);
  });

  it('linkedCounterpart считает вторую сторону', () => {
    expect(linkedCounterpart(1600, 1200, 'width', 800)).toBe(600);
    expect(linkedCounterpart(1600, 1200, 'height', 600)).toBe(800);
  });

  it('formatBytes форматирует по-русски', () => {
    expect(formatBytes(0)).toBe('0 Б');
    expect(formatBytes(900)).toBe('900 Б');
    expect(formatBytes(1536)).toBe('1,5 КБ');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2,5 МБ');
    expect(formatBytes(3 * 1024 * 1024 * 1024)).toBe('3,00 ГБ');
  });
});
