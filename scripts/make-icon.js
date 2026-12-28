'use strict';
/**
 * Генератор собственной иконки KadrFit (бирюзовый скруглённый квадрат
 * с белой диагональной двунаправленной стрелкой). Пишет build/icon.png (512)
 * и build/icon.ico (256, 128, 64, 48, 32, 16) без внешних зависимостей.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT_DIR = path.join(__dirname, '..', 'build');
fs.mkdirSync(OUT_DIR, { recursive: true });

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
function pngChunk(kind, body) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(body.length, 0);
  const kb = Buffer.from(kind, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([kb, body])), 0);
  return Buffer.concat([len, kb, body, crc]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function inTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function sampleColor(u, v) {
  // Скруглённый квадрат: поля 4% и радиус 22%.
  const m = 0.04;
  const r = 0.22;
  const x0 = m;
  const y0 = m;
  const x1 = 1 - m;
  const y1 = 1 - m;
  const cx = Math.max(x0 + r, Math.min(x1 - r, u));
  const cy = Math.max(y0 + r, Math.min(y1 - r, v));
  const inside = (u >= x0 && u <= x1 && v >= y0 && v <= y1) &&
    Math.hypot(u - cx, v - cy) <= r;
  if (!inside) return null;

  // Градиент по диагонали.
  const g = Math.max(0, Math.min(1, (u + v) / 2));
  let R = Math.round(0x15 + (0x0a - 0x15) * g);
  let G = Math.round(0x82 + (0x52 - 0x82) * g);
  let B = Math.round(0x70 + (0x46 - 0x70) * g);

  // Белая двунаправленная диагональная стрелка.
  const thick = 0.042;
  const dLine = distToSegment(u, v, 0.27, 0.73, 0.73, 0.27);
  const d = 1 / Math.SQRT2;
  const tip1x = 0.815; const tip1y = 0.185;
  const base1x = tip1x - d * 0.20; const base1y = tip1y + d * 0.20;
  const p1x = -d * 0.115; const p1y = -d * 0.115;
  const d2 = 1 / Math.SQRT2;
  const tip2x = 0.185; const tip2y = 0.815;
  const base2x = tip2x + d2 * 0.20; const base2y = tip2y - d2 * 0.20;
  const arrowHead1 = inTriangle(
    u, v,
    tip1x, tip1y,
    base1x + d * 0.115, base1y + d * 0.115,
    base1x - d * 0.115, base1y - d * 0.115
  );
  const arrowHead2 = inTriangle(
    u, v,
    tip2x, tip2y,
    base2x - d2 * 0.115, base2y - d2 * 0.115,
    base2x + d2 * 0.115, base2y + d2 * 0.115
  );
  void p1x; void p1y;
  if (dLine <= thick || arrowHead1 || arrowHead2) {
    R = 255; G = 255; B = 255;
  }
  return [R, G, B];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const SS = 3;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          const c = sampleColor(u, v);
          if (c) {
            r += c[0]; g += c[1]; b += c[2]; a += 1;
          }
        }
      }
      const n = SS * SS;
      const o = (y * size + x) * 4;
      if (a > 0) {
        rgba[o] = Math.round(r / a);
        rgba[o + 1] = Math.round(g / a);
        rgba[o + 2] = Math.round(b / a);
        rgba[o + 3] = Math.round((a / n) * 255);
      } else {
        rgba[o] = 0; rgba[o + 1] = 0; rgba[o + 2] = 0; rgba[o + 3] = 0;
      }
    }
  }
  return rgba;
}

function encodePngRgba(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc(size * (stride + 1));
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeIco(pngEntries) {
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  pngEntries.forEach(({ size, png }, i) => {
    const o = i * 16;
    dir[o] = size >= 256 ? 0 : size;
    dir[o + 1] = size >= 256 ? 0 : size;
    dir[o + 2] = 0;
    dir[o + 3] = 0;
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(png.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([header, dir, ...pngEntries.map((e) => e.png)]);
}

const big = encodePngRgba(512, renderIcon(512));
fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), big);
const sizes = [256, 128, 64, 48, 32, 16];
const entries = sizes.map((size) => ({ size, png: encodePngRgba(size, renderIcon(size)) }));
fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), makeIco(entries));
console.log('Созданы build/icon.png (512) и build/icon.ico (256…16)');
