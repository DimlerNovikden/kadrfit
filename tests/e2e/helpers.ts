import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const electronPath = require('electron') as unknown as string;

export interface Launched {
  app: ElectronApplication;
  page: Page;
  userDataDir: string;
  consoleErrors: string[];
  pageErrors: string[];
  externalRequests: string[];
}

export async function launchApp(extraEnv: Record<string, string> = {}): Promise<Launched> {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-profile-'));
  const app = await electron.launch({
    executablePath: electronPath,
    args: ['.'],
    cwd: path.resolve(__dirname, '..', '..'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      KADRFIT_USER_DATA: userDataDir,
      ...extraEnv,
    },
  });
  const page = await app.firstWindow();
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const externalRequests: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('request', (req) => {
    if (/^https?:/i.test(req.url())) externalRequests.push(req.url());
  });
  await page.waitForLoadState('domcontentloaded');
  await page.getByTestId('theme-toggle').waitFor();
  return { app, page, userDataDir, consoleErrors, pageErrors, externalRequests };
}

export async function closeApp(launched: Launched): Promise<void> {
  await launched.app.close();
  try {
    fs.rmSync(launched.userDataDir, { recursive: true, force: true });
  } catch {
    // профиль мог остаться заблокированным ОС — не валим тест
  }
}

// --------------------------------------------------------------- PNG

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(kind: string, body: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(body.length, 0);
  const kb = Buffer.from(kind, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([kb, body])), 0);
  return Buffer.concat([len, kb, body, crc]);
}

export function encodePngRgba(
  width: number,
  height: number,
  pixel: (x: number, y: number) => [number, number, number, number]
): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixel(x, y);
      const o = rowOff + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function readPngSize(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

export function readBmpSize(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  return { width: buf.readInt32LE(18), height: buf.readInt32LE(22) };
}

export function readGifSize(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
}

/** Создаёт анимированный GIF из двух однотонных кадров через gifenc. */
function writeAnimatedGif(
  filePath: string,
  frames: { rgb: [number, number, number]; delay: number }[],
  width = 40,
  height = 30
): void {
  const gif = GIFEncoder();
  for (const frame of frames) {
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      rgba[i * 4] = frame.rgb[0];
      rgba[i * 4 + 1] = frame.rgb[1];
      rgba[i * 4 + 2] = frame.rgb[2];
      rgba[i * 4 + 3] = 255;
    }
    const palette = quantize(rgba, 256, { format: 'rgb565' });
    const indexed = applyPalette(rgba, palette, 'rgb565');
    gif.writeFrame(indexed, width, height, { palette, delay: frame.delay });
  }
  gif.finish();
  fs.writeFileSync(filePath, Buffer.from(gif.bytes()));
}

// --------------------------------------------------------------- BMP

export function encodeBmp24(width: number, height: number, rgb: [number, number, number]): Buffer {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelDataSize = rowSize * height;
  const out = Buffer.alloc(54 + pixelDataSize);
  out[0] = 0x42; out[1] = 0x4d;
  out.writeUInt32LE(54 + pixelDataSize, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(pixelDataSize, 34);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const o = 54 + y * rowSize + x * 3;
      out[o] = rgb[2]; out[o + 1] = rgb[1]; out[o + 2] = rgb[0];
    }
  }
  return out;
}

// --------------------------------------------------------------- Фикстуры

export interface Fixtures {
  dir: string;
  widePng: string;
  alphaPng: string;
  squareWebp: string;
  picBmp: string;
  animGif: string;
  animatedGif: string;
  noisyJpg: string;
  badPng: string;
  noteTxt: string;
  cyrillicPng: string;
  bigPng: string;
}

export const GIF_1X1 = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);

/**
 * Создаёт тестовые изображения. Для WebP нужен Chromium (renderer),
 * для JPEG — nativeImage главного процесса; остальное пишется на Node.
 */
export async function createFixtures(
  app: ElectronApplication,
  page: Page
): Promise<Fixtures> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-fixtures-'));

  // wide.png 1600x1200: красный с зелёной полосой для отличий
  const widePng = path.join(dir, 'wide.png');
  fs.writeFileSync(
    widePng,
    encodePngRgba(1600, 1200, (x, y) =>
      x < 400 ? [220, 40, 40, 255] : [x % 256, y % 256, 120, 255]
    )
  );

  // alpha.png 100x100: синий, центр 40x40 прозрачный
  const alphaPng = path.join(dir, 'alpha.png');
  fs.writeFileSync(
    alphaPng,
    encodePngRgba(100, 100, (x, y) =>
      x >= 30 && x < 70 && y >= 30 && y < 70 ? [0, 0, 0, 0] : [20, 90, 220, 255]
    )
  );

  // pic.bmp 800x600: зелёный
  const picBmp = path.join(dir, 'pic.bmp');
  fs.writeFileSync(picBmp, encodeBmp24(800, 600, [30, 160, 90]));

  // anim.gif: 1x1 статичный GIF
  const animGif = path.join(dir, 'anim.gif');
  fs.writeFileSync(animGif, GIF_1X1);

  // animated.gif 40x30: два кадра (красный → зелёный) с задержками
  const animatedGif = path.join(dir, 'animated.gif');
  writeAnimatedGif(animatedGif, [
    { rgb: [255, 0, 0], delay: 120 },
    { rgb: [0, 200, 60], delay: 80 },
  ]);

  // кириллица, пробелы и скобки в имени
  const cyrillicPng = path.join(dir, "Фото объекта & 'тест' (1).png");
  fs.writeFileSync(
    cyrillicPng,
    encodePngRgba(320, 240, () => [200, 180, 60, 255])
  );

  // big.png 400x300: шум для JPEG
  const noisyPngPath = path.join(dir, 'noisy.png');
  const noisyPng = encodePngRgba(400, 300, (x, y) => {
    const v = (x * 73 + y * 151 + ((x * y) % 251)) % 256;
    return [v, (v * 3) % 256, (v * 7) % 256, 255];
  });
  fs.writeFileSync(noisyPngPath, noisyPng);

  // noisy.jpg 400x300: конвертируем PNG→JPEG через nativeImage Electron
  const jpegArr = (await app.evaluate(
    ({ nativeImage }, data: number[]) => {
      const img = nativeImage.createFromBuffer(Buffer.from(data));
      return Array.from(img.toJPEG(95));
    },
    Array.from(noisyPng)
  )) as number[];
  const noisyJpg = path.join(dir, 'noisy.jpg');
  fs.writeFileSync(noisyJpg, Buffer.from(jpegArr));

  // square.webp 1200x1200: рисуем в renderer и кодируем canvas.toDataURL
  const dataUrl = (await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 1200;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 1200, 1200);
    g.addColorStop(0, '#2a7f6f');
    g.addColorStop(1, '#d9a441');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1200, 1200);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(200, 200, 800, 800);
    return c.toDataURL('image/webp', 0.9);
  })) as string;
  if (!dataUrl.startsWith('data:image/webp')) {
    throw new Error('WebP-фикстура не создалась: canvas не поддерживает webp');
  }
  const squareWebp = path.join(dir, 'square.webp');
  fs.writeFileSync(squareWebp, Buffer.from(dataUrl.split(',')[1], 'base64'));

  // big.png 300x200: три изображения для пакетной обработки
  const bigPng = path.join(dir, 'big.png');
  fs.writeFileSync(
    bigPng,
    encodePngRgba(300, 200, (x, y) => [40, (x + y) % 256, 100, 255])
  );

  const badPng = path.join(dir, 'bad.png');
  fs.writeFileSync(badPng, 'это не PNG, а текст');
  const noteTxt = path.join(dir, 'note.txt');
  fs.writeFileSync(noteTxt, 'просто заметка');

  return {
    dir, widePng, alphaPng, squareWebp, picBmp, animGif, animatedGif, noisyJpg,
    badPng, noteTxt, cyrillicPng, bigPng,
  };
}

export function listFiles(dir: string): string[] {
  return fs.readdirSync(dir).sort();
}
