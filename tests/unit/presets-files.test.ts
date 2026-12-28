import { describe, expect, it } from 'vitest';
import { PRESETS, applyPreset } from '../../src/renderer/lib/presets';
import {
  OUTPUT_FORMAT_OPTIONS,
  detectFormat,
  fileKey,
  resolveTargetFormat,
} from '../../src/renderer/lib/files';
import { encodeGifFrames } from '../../src/renderer/lib/gif';
import { encodeBmp } from '../../src/renderer/lib/bmp';
import {
  buildOutputFileName,
  sanitizeBaseName,
  uniqueFileName,
  validateFileName,
} from '../../src/shared/fileNames';

describe('пресеты', () => {
  it('ширинные пресеты сохраняют пропорции', () => {
    const article = PRESETS.find((p) => p.id === 'article')!;
    expect(article.lockAspect).toBe(true);
    expect(applyPreset(article, { width: 1600, height: 1200 })).toEqual({
      width: 1200,
      height: 900,
    });
  });

  it('фиксированные пресеты задают обе стороны', () => {
    const cover = PRESETS.find((p) => p.id === 'cover')!;
    expect(cover.lockAspect).toBe(false);
    expect(applyPreset(cover, { width: 1600, height: 1200 })).toEqual({
      width: 1200,
      height: 630,
    });
    const avatar = PRESETS.find((p) => p.id === 'avatar-square')!;
    expect(applyPreset(avatar, { width: 800, height: 600 })).toEqual({
      width: 400,
      height: 400,
    });
  });

  it('пресет без файлов даёт нейтральную высоту-плейсхолдер', () => {
    const article = PRESETS.find((p) => p.id === 'article')!;
    expect(applyPreset(article)).toEqual({ width: 1200, height: 800 });
  });
});

describe('определение формата', () => {
  it('распознаёт поддерживаемые расширения', () => {
    expect(detectFormat('a.png')?.outputMime).toBe('image/png');
    expect(detectFormat('a.JPG')?.outputMime).toBe('image/jpeg');
    expect(detectFormat('a.jpeg')?.outputExt).toBe('jpg');
    expect(detectFormat('a.WebP')?.outputMime).toBe('image/webp');
    expect(detectFormat('a.bmp')?.outputMime).toBe('image/bmp');
  });

  it('GIF по умолчанию сохраняется как GIF (анимация сохраняется)', () => {
    const gif = detectFormat('anim.gif');
    expect(gif?.kind).toBe('gif');
    expect(gif?.outputMime).toBe('image/gif');
    expect(gif?.outputExt).toBe('gif');
  });

  it('resolveTargetFormat: «как в исходном» и явная конвертация', () => {
    const png = detectFormat('a.png')!;
    const gif = detectFormat('a.gif')!;
    expect(resolveTargetFormat(gif, 'original')).toEqual({
      mime: 'image/gif', ext: 'gif', lossy: false,
    });
    expect(resolveTargetFormat(png, 'png')).toEqual({
      mime: 'image/png', ext: 'png', lossy: false,
    });
    expect(resolveTargetFormat(png, 'jpeg')).toEqual({
      mime: 'image/jpeg', ext: 'jpg', lossy: true,
    });
    expect(resolveTargetFormat(gif, 'webp')).toEqual({
      mime: 'image/webp', ext: 'webp', lossy: true,
    });
    expect(resolveTargetFormat(gif, 'bmp')).toEqual({
      mime: 'image/bmp', ext: 'bmp', lossy: false,
    });
    expect(OUTPUT_FORMAT_OPTIONS.map((o) => o.value)).toEqual([
      'original', 'png', 'jpeg', 'webp', 'bmp',
    ]);
  });

  it('отклоняет неподдерживаемые типы', () => {
    expect(detectFormat('doc.pdf')).toBeNull();
    expect(detectFormat('photo.tiff')).toBeNull();
    expect(detectFormat('noext')).toBeNull();
    expect(detectFormat('noext', 'image/png')?.kind).toBe('png');
  });

  it('fileKey учитывает имя, размер и дату', () => {
    expect(fileKey({ name: 'a.png', size: 10, lastModified: 5 })).toBe('a.png|10|5');
  });
});

describe('имена файлов', () => {
  it('валидирует безопасные базовые имена', () => {
    expect(validateFileName('photo_800x600.png')).toBeNull();
    expect(validateFileName('Фото 2026 (1).jpg')).toBeNull();
  });

  it('отклоняет path traversal, разделители, NUL, зарезервированные имена', () => {
    expect(validateFileName('../evil.png')).not.toBeNull();
    expect(validateFileName('sub/evil.png')).not.toBeNull();
    expect(validateFileName('sub\\evil.png')).not.toBeNull();
    expect(validateFileName('bad\u0000name.png')).not.toBeNull();
    expect(validateFileName('CON.png')).not.toBeNull();
    expect(validateFileName('nul')).not.toBeNull();
    expect(validateFileName('COM1.txt')).not.toBeNull();
    expect(validateFileName('trailing.')).not.toBeNull();
    expect(validateFileName('trailing ')).not.toBeNull();
    expect(validateFileName('')).not.toBeNull();
    expect(validateFileName(123)).not.toBeNull();
  });

  it('санитизирует основу имени', () => {
    expect(sanitizeBaseName('a:b*c?')).toBe('a_b_c_');
    expect(sanitizeBaseName('   ')).toBe('image');
    expect(sanitizeBaseName('CON')).toBe('_CON');
    expect(sanitizeBaseName('<script>alert(1)</script>')).not.toMatch(/[<>]/);
  });

  it('строит имя результата с размерами и расширением', () => {
    expect(buildOutputFileName('photo.final.jpg', 800, 600, 'jpg')).toBe('photo.final_800x600.jpg');
    expect(buildOutputFileName('anim.gif', 320, 240, 'png')).toBe('anim_320x240.png');
    expect(buildOutputFileName('без-расширения', 10, 20, '.png')).toBe('без-расширения_10x20.png');
    expect(buildOutputFileName('.hidden', 10, 20, 'png')).toBe('hidden_10x20.png');
  });

  it('подбирает уникальное имя при коллизии', () => {
    const taken = new Set(['a_1x1.png', 'a_1x1 (1).png']);
    expect(uniqueFileName('a_1x1.png', (n) => taken.has(n))).toBe('a_1x1 (2).png');
    expect(uniqueFileName('new.png', () => false)).toBe('new.png');
  });
});

describe('GIF-кодировщик (gifenc)', () => {
  it('кодирует два кадра с разными цветами и задержкой', () => {
    const w = 8; const h = 6;
    const red = new Uint8ClampedArray(w * h * 4);
    const green = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      red[i * 4] = 255; red[i * 4 + 1] = 0; red[i * 4 + 2] = 0; red[i * 4 + 3] = 255;
      green[i * 4] = 0; green[i * 4 + 1] = 255; green[i * 4 + 2] = 0; green[i * 4 + 3] = 255;
    }
    const bytes = encodeGifFrames(
      [{ rgba: red, delayMs: 120 }, { rgba: green, delayMs: 80 }],
      w, h
    );
    expect(Buffer.from(bytes.subarray(0, 6)).toString('latin1')).toBe('GIF89a');
    // два изображения-кадра (маркер 0x2C перед каждым кадром) встречаются в потоке
    expect(bytes.includes(0x2c)).toBe(true);
    expect(bytes.length).toBeGreaterThan(100);
  });

  it('пустой список кадров — ошибка', () => {
    expect(() => encodeGifFrames([], 10, 10)).toThrow(/Нет кадров/);
  });
});

describe('BMP-кодировщик', () => {
  it('пишет корректные заголовки и пиксели', () => {
    // 2x2: красный, зелёный / синий, белый (RGBA)
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255, 0, 255, 0, 255,
      0, 0, 255, 255, 255, 255, 255, 255,
    ]);
    const bmp = encodeBmp(2, 2, rgba);
    const view = new DataView(bmp.buffer);
    const rowSize = Math.ceil((2 * 3) / 4) * 4; // 8
    expect(bmp[0]).toBe(0x42);
    expect(bmp[1]).toBe(0x4d);
    expect(view.getUint32(2, true)).toBe(54 + rowSize * 2);
    expect(view.getUint32(10, true)).toBe(54);
    expect(view.getUint32(14, true)).toBe(40);
    expect(view.getInt32(18, true)).toBe(2);
    expect(view.getInt32(22, true)).toBe(2);
    expect(view.getUint16(28, true)).toBe(24);
    // Нижняя строка (синий, белый) идёт первой (bottom-up): BGR.
    expect([...bmp.subarray(54, 60)]).toEqual([255, 0, 0, 255, 255, 255]);
    // Верхняя строка (красный, зелёный)
    expect([...bmp.subarray(54 + rowSize, 54 + rowSize + 6)]).toEqual([0, 0, 255, 0, 255, 0]);
  });
});
