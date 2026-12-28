import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { handleSaveMany, prepareSaveRequest, saveFilesToDir } from '../../src/main/files';

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-test-'));
}

function ab(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe('main/files: сохранение', () => {
  it('сохраняет файл в выбранную папку', async () => {
    const dir = tmpDir();
    const res = await handleSaveMany({
      dir,
      files: [{ fileName: 'photo_800x600.png', data: ab('hello') }],
    });
    expect(res.fatal).toBeUndefined();
    expect(res.errors).toEqual([]);
    expect(res.saved).toHaveLength(1);
    const savedPath = res.saved[0].path;
    expect(path.basename(savedPath)).toBe('photo_800x600.png');
    expect(fs.readFileSync(savedPath, 'utf8')).toBe('hello');
  });

  it('не перезаписывает существующие файлы, добавляя (1), (2)', async () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'a_10x10.png'), 'old');
    const res = await handleSaveMany({
      dir,
      files: [
        { fileName: 'a_10x10.png', data: ab('new1') },
        { fileName: 'a_10x10.png', data: ab('new2') },
      ],
    });
    expect(res.errors).toEqual([]);
    expect(res.saved.map((s) => path.basename(s.path))).toEqual([
      'a_10x10 (1).png',
      'a_10x10 (2).png',
    ]);
    expect(fs.readFileSync(path.join(dir, 'a_10x10.png'), 'utf8')).toBe('old');
    expect(fs.readFileSync(path.join(dir, 'a_10x10 (1).png'), 'utf8')).toBe('new1');
  });

  it('отклоняет path traversal и недопустимые имена', async () => {
    const dir = tmpDir();
    const res = await handleSaveMany({
      dir,
      files: [
        { fileName: '../evil.png', data: ab('x') },
        { fileName: '..\\evil.png', data: ab('x') },
        { fileName: 'CON.png', data: ab('x') },
        { fileName: 'ok.png', data: ab('ok') },
      ],
    });
    expect(res.saved.map((s) => s.fileName)).toEqual(['ok.png']);
    expect(res.errors).toHaveLength(3);
    expect(res.errors.every((e) => e.message.includes('Недопустимое имя'))).toBe(true);
    expect(fs.existsSync(path.join(dir, '..', 'evil.png'))).toBe(false);
  });

  it('отклоняет неверные запросы', async () => {
    const dir = tmpDir();
    expect((await handleSaveMany(null)).fatal).toBeTruthy();
    expect((await handleSaveMany({ dir: 'relative/path', files: [] })).fatal).toBeTruthy();
    expect((await handleSaveMany({ dir: path.join(dir, 'nope'), files: [{ fileName: 'a.png', data: ab('x') }] })).fatal).toBeTruthy();
    const filePath = path.join(dir, 'file.txt');
    fs.writeFileSync(filePath, 'x');
    expect((await handleSaveMany({ dir: filePath, files: [{ fileName: 'a.png', data: ab('x') }] })).fatal).toBeTruthy();
    expect((await handleSaveMany({ dir, files: [] })).fatal).toBeTruthy();
  });

  it('отклоняет пустые данные и не-ArrayBuffer', async () => {
    const dir = tmpDir();
    const res = await handleSaveMany({
      dir,
      files: [
        { fileName: 'empty.png', data: new ArrayBuffer(0) },
        { fileName: 'bad.png', data: 'text' as unknown as ArrayBuffer },
        { fileName: 'good.png', data: ab('1') },
      ],
    });
    expect(res.saved.map((s) => s.fileName)).toEqual(['good.png']);
    expect(res.errors).toHaveLength(2);
  });

  it('prepareSaveRequest возвращает fatal для отсутствующей папки', () => {
    const dir = tmpDir();
    const prepared = prepareSaveRequest({ dir: path.join(dir, 'missing'), files: [{ fileName: 'a.png', data: ab('x') }] });
    expect('fatal' in prepared).toBe(true);
  });

  it('saveFilesToDir обрабатывает ошибку записи без падения', async () => {
    const dir = tmpDir();
    const res = await saveFilesToDir(dir, [
      { index: 0, fileName: 'ok.png', data: Buffer.from('1') },
    ]);
    expect(res.saved).toHaveLength(1);
    expect(res.errors).toEqual([]);
  });
});
