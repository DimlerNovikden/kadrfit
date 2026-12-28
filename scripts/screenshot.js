'use strict';
/** Делает скриншоты интерфейса для документации (docs/screenshots). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { _electron: electron } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const electronPath = require('electron');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(kind, body) {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length, 0);
  const kb = Buffer.from(kind, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([kb, body])), 0);
  return Buffer.concat([len, kb, body, crc]);
}
function makePng(filePath, w, h, pixel) {
  const stride = w * 4;
  const raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y += 1) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < w; x += 1) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * (stride + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  fs.writeFileSync(filePath, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]));
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-shot-'));
  const profile = path.join(tmp, 'profile');
  const f1 = path.join(tmp, 'закат-в-горах.png');
  const f2 = path.join(tmp, 'обложка-статьи.png');
  const f3 = path.join(tmp, 'аватар.png');
  makePng(f1, 1600, 1200, (x, y) => [
    Math.round(240 - (y * 80) / 1200),
    Math.round(120 + (y * 100) / 1200),
    Math.round(80 + (x * 80) / 1600),
    255,
  ]);
  makePng(f2, 1200, 1200, (x, y) => [
    Math.round(30 + (x * 60) / 1200),
    Math.round(120 + (y * 70) / 1200),
    Math.round(110 + (x * 60) / 1200),
    255,
  ]);
  makePng(f3, 800, 600, (x, y) => [
    Math.round(230 - (x * 60) / 800),
    Math.round(180 + (y * 40) / 600),
    Math.round(60 + (x * 80) / 800),
    255,
  ]);

  const app = await electron.launch({
    executablePath: electronPath,
    args: ['.'],
    cwd: ROOT,
    env: { ...process.env, KADRFIT_USER_DATA: profile },
  });
  try {
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.getByTestId('theme-toggle').waitFor();

    // Светлая тема, пустое состояние
    for (let i = 0; i < 3; i += 1) {
      if ((await page.locator('html').getAttribute('data-theme')) === 'light') break;
      await page.getByTestId('theme-toggle').click();
    }
    await page.screenshot({ path: path.join(OUT, '01-empty-light.png') });

    // Добавляем файлы, выбираем пиксели и ширину 800, применяем
    await page.getByTestId('file-input').setInputFiles([f1, f2, f3]);
    await page.getByTestId('file-row').nth(2).waitFor();
    await page.locator('label.segment', { hasText: 'Пиксели' }).click();
    const w = page.getByTestId('width-input');
    await w.fill('800');
    await w.press('Enter');
    await page.getByTestId('apply-button').click();
    await page.getByTestId('file-status').filter({ hasText: 'Готово' }).nth(2).waitFor();
    await page.screenshot({ path: path.join(OUT, '02-files-light.png') });

    // Тёмная тема
    while ((await page.locator('html').getAttribute('data-theme')) !== 'dark') {
      await page.getByTestId('theme-toggle').click();
    }
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, '03-files-dark.png') });
    console.log('Скриншоты сохранены в', OUT);
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
