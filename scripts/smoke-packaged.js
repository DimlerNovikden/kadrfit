'use strict';
/** Дымовой тест упакованной сборки (release/win-unpacked/KadrFit.exe). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { _electron: electron } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'release', 'win-unpacked', 'KadrFit.exe');

function tinyPng(filePath) {
  const w = 40; const h = 30;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y += 1) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x += 1) {
      const o = y * (w * 4 + 1) + 1 + x * 4;
      raw[o] = 200; raw[o + 1] = 120; raw[o + 2] = 60; raw[o + 3] = 255;
    }
  }
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (kind, body) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(body.length, 0);
    const kb = Buffer.from(kind, 'latin1');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([kb, body])), 0);
    return Buffer.concat([len, kb, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  fs.writeFileSync(filePath, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}

(async () => {
  if (!fs.existsSync(EXE)) throw new Error(`Нет файла ${EXE}. Сначала выполните npm run dist.`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-smoke-'));
  const img = path.join(tmp, 'packaged.png');
  tinyPng(img);
  const app = await electron.launch({
    executablePath: EXE,
    args: [],
    env: { ...process.env, KADRFIT_USER_DATA: path.join(tmp, 'profile') },
  });
  const errors = [];
  try {
    const page = await app.firstWindow();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.getByTestId('theme-toggle').waitFor();
    await page.getByTestId('file-input').setInputFiles([img]);
    await page.getByTestId('file-row').waitFor();
    await page.getByTestId('apply-button').click();
    await page.getByTestId('file-status').filter({ hasText: 'Готово' }).waitFor();
    const result = await page.getByTestId('result-line').textContent();
    if (!result || !result.includes('20×15')) {
      throw new Error(`Неожиданный результат: ${result}`);
    }
    console.log('Упакованное приложение работает:', result.trim());
    console.log('Ошибок консоли:', errors.length);
    if (errors.length) throw new Error(errors.join('; '));
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
