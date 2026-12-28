import { buildOutputFileName } from '../../shared/fileNames';
import { encodeBmp } from './bmp';
import { resolveTargetFormat } from './files';
import { encodeGifFrames } from './gif';
import { clampQuality, computeOutputSize } from './resize';
import type { DetectedFormat, ResizeResult, ResizeSettings, TargetFormat } from './types';

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type AnyContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

const MAX_GIF_FRAMES = 1000;

function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function get2d(canvas: AnyCanvas): AnyContext {
  const ctx = canvas.getContext('2d') as AnyContext | null;
  if (!ctx) throw new Error('Не удалось создать графический контекст');
  return ctx;
}

async function canvasToBlob(canvas: AnyCanvas, type: string, quality?: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type, quality });
  }
  const html = canvas as HTMLCanvasElement;
  return new Promise<Blob>((resolve, reject) => {
    html.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Не удалось закодировать изображение'));
    }, type, quality);
  });
}

/** Миниатюра для списка файлов (не более 160 px по длинной стороне). */
export async function makeThumbnail(bitmap: ImageBitmap, maxSide = 160): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = makeCanvas(w, h);
  const ctx = get2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(bitmap, 0, 0, w, h);
  try {
    return await canvasToBlob(canvas, 'image/webp', 0.85);
  } catch {
    return canvasToBlob(canvas, 'image/png');
  }
}

export interface ProcessSource {
  file: File;
  name: string;
  width: number;
  height: number;
  format: DetectedFormat;
}

function drawStaticFrame(
  bitmap: ImageBitmap,
  outWidth: number,
  outHeight: number,
  target: TargetFormat
): AnyCanvas {
  const canvas = makeCanvas(outWidth, outHeight);
  const ctx = get2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (target.mime === 'image/jpeg' || target.mime === 'image/bmp') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outWidth, outHeight);
  }
  ctx.drawImage(bitmap, 0, 0, outWidth, outHeight);
  return canvas;
}

async function encodeCanvasBlob(
  canvas: AnyCanvas,
  target: TargetFormat,
  quality: number
): Promise<Blob> {
  if (target.mime === 'image/bmp') {
    const ctx = get2d(canvas);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const bytes = encodeBmp(canvas.width, canvas.height, imageData.data);
    return new Blob([bytes as BlobPart], { type: 'image/bmp' });
  }
  const q = target.lossy ? clampQuality(quality) / 100 : undefined;
  return canvasToBlob(canvas, target.mime, q);
}

/** Если ImageDecoder недоступен/не смог открыть GIF — кодируем первый кадр как одиночный GIF. */
async function encodeFirstFrameAsGif(
  src: ProcessSource,
  outWidth: number,
  outHeight: number
): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(src.file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Не удалось декодировать GIF');
  }
  try {
    const canvas = makeCanvas(outWidth, outHeight);
    const ctx = get2d(canvas);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, outWidth, outHeight);
    const imageData = ctx.getImageData(0, 0, outWidth, outHeight);
    const bytes = encodeGifFrames(
      [{ rgba: imageData.data, delayMs: 100 }],
      outWidth,
      outHeight
    );
    return new Blob([bytes as BlobPart], { type: 'image/gif' });
  } finally {
    bitmap.close();
  }
}

/** Покадровый ресайз анимированного GIF через WebCodecs ImageDecoder + gifenc. */
async function processGifAnimation(
  src: ProcessSource,
  outWidth: number,
  outHeight: number
): Promise<Blob> {
  const ImgDecoder = (globalThis as unknown as {
    ImageDecoder?: new (init: { data: BufferSource; type: string }) => {
      tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
      completed: Promise<void>;
      decode: (opts: { frameIndex: number }) => Promise<{ image: VideoFrame }>;
      close: () => void;
    };
  }).ImageDecoder;
  if (typeof ImgDecoder === 'undefined') {
    return encodeFirstFrameAsGif(src, outWidth, outHeight);
  }
  let decoder: InstanceType<typeof ImgDecoder> | null = null;
  try {
    const data = await src.file.arrayBuffer();
    decoder = new ImgDecoder({ data, type: 'image/gif' });
    await decoder.tracks.ready;
    await decoder.completed;
    const frameCount = decoder.tracks.selectedTrack?.frameCount ?? 0;
    if (!frameCount || frameCount <= 1) {
      decoder.close();
      return encodeFirstFrameAsGif(src, outWidth, outHeight);
    }
    if (frameCount > MAX_GIF_FRAMES) {
      throw new Error(`GIF содержит слишком много кадров (${frameCount}, максимум ${MAX_GIF_FRAMES})`);
    }
    const frames: { rgba: Uint8ClampedArray; delayMs: number }[] = [];
    const canvas = makeCanvas(outWidth, outHeight);
    const ctx = get2d(canvas);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (let i = 0; i < frameCount; i += 1) {
      const { image } = await decoder.decode({ frameIndex: i });
      try {
        ctx.clearRect(0, 0, outWidth, outHeight);
        ctx.drawImage(image as unknown as CanvasImageSource, 0, 0, outWidth, outHeight);
        const imageData = ctx.getImageData(0, 0, outWidth, outHeight);
        // Копируем данные: буфер getImageData переиспользуется только этим кадром,
        // но храним отдельно для кодирования после декодирования всех кадров.
        const copy = new Uint8ClampedArray(imageData.data);
        const durationMs = Math.round((image.duration ?? 100000) / 1000);
        frames.push({ rgba: copy, delayMs: durationMs > 0 ? durationMs : 100 });
      } finally {
        image.close();
      }
    }
    const bytes = encodeGifFrames(frames, outWidth, outHeight);
    return new Blob([bytes as BlobPart], { type: 'image/gif' });
  } catch (exc) {
    if (exc instanceof Error && exc.message.startsWith('GIF содержит')) throw exc;
    // Повреждённый/неподдерживаемый ImageDecoder GIF — пробуем первый кадр.
    return encodeFirstFrameAsGif(src, outWidth, outHeight);
  } finally {
    try {
      decoder?.close();
    } catch {
      // уже закрыт
    }
  }
}

/**
 * Масштабирует изображение и кодирует в выбранный формат:
 * «как в исходном» сохраняет формат (для GIF — анимацию), иначе конвертирует
 * в PNG / JPEG / WebP / BMP (для GIF при конвертации берётся первый кадр).
 */
export async function processImage(src: ProcessSource, settings: ResizeSettings): Promise<ResizeResult> {
  const out = computeOutputSize(src.width, src.height, settings);
  const target = resolveTargetFormat(src.format, settings.outputFormat);

  let blob: Blob;
  if (target.mime === 'image/gif') {
    blob = await processGifAnimation(src, out.width, out.height);
  } else {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(src.file, { imageOrientation: 'from-image' });
    } catch {
      throw new Error('Не удалось декодировать изображение');
    }
    try {
      const canvas = drawStaticFrame(bitmap, out.width, out.height, target);
      blob = await encodeCanvasBlob(canvas, target, settings.quality);
    } catch (exc) {
      if (exc instanceof Error && exc.message.startsWith('Не удалось')) throw exc;
      const msg = exc instanceof Error ? exc.message : 'неизвестная ошибка';
      throw new Error(`Не удалось обработать изображение: ${msg}`);
    } finally {
      bitmap.close();
    }
  }
  if (!blob || blob.size === 0) throw new Error('Получился пустой файл');
  const fileName = buildOutputFileName(src.name, out.width, out.height, target.ext);
  return {
    blob,
    width: out.width,
    height: out.height,
    size: blob.size,
    fileName,
  };
}
