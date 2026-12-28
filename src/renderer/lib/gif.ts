import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export interface GifFrameInput {
  /** RGBA-пиксели кадра (ширина × высота × 4). */
  rgba: Uint8ClampedArray | Uint8Array;
  /** Задержка кадра в миллисекундах. */
  delayMs: number;
}

/**
 * Кодирует последовательность кадров в GIF (gifenc, MIT).
 * Для кадров с прозрачностью используется палитра RGBA4444 и 1-битная прозрачность.
 */
export function encodeGifFrames(
  frames: GifFrameInput[],
  width: number,
  height: number
): Uint8Array {
  if (!frames.length) throw new Error('Нет кадров для GIF');
  const gif = GIFEncoder();
  frames.forEach((frame, index) => {
    const rgba = frame.rgba;
    let hasAlpha = false;
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] < 250) {
        hasAlpha = true;
        break;
      }
    }
    const format = hasAlpha ? 'rgba4444' : 'rgb565';
    const palette = quantize(
      rgba,
      256,
      hasAlpha ? { format: 'rgba4444', oneBitAlpha: true } : { format: 'rgb565' }
    );
    const indexed = applyPalette(rgba, palette, format);
    const delay = Math.max(20, Math.round(frame.delayMs));
    const opts: Record<string, unknown> = {
      palette,
      delay,
      repeat: index === 0 ? 0 : undefined,
    };
    if (opts.repeat === undefined) delete opts.repeat;
    if (hasAlpha) {
      const transparentIndex = palette.findIndex((c) => c.length > 3 && c[3] < 128);
      if (transparentIndex >= 0) {
        opts.transparent = true;
        opts.transparentIndex = transparentIndex;
      }
    }
    gif.writeFrame(indexed, width, height, opts);
  });
  gif.finish();
  return gif.bytes();
}
