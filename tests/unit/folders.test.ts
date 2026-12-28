import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readFolderImages } from '../../src/main/folders';

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-folder-'));
}

describe('main/folders: чтение папки', () => {
  it('читает поддерживаемые изображения и пропускает остальное', () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'b.JPG'), 'jpeg-bytes');
    fs.writeFileSync(path.join(dir, 'a.png'), 'png-bytes');
    fs.writeFileSync(path.join(dir, 'c.webp'), 'webp-bytes');
    fs.writeFileSync(path.join(dir, 'd.gif'), 'gif-bytes');
    fs.writeFileSync(path.join(dir, 'note.txt'), 'not an image');
    fs.writeFileSync(path.join(dir, 'empty.png'), '');
    fs.mkdirSync(path.join(dir, 'sub'));
    fs.writeFileSync(path.join(dir, 'sub', 'nested.png'), 'nested');

    const res = readFolderImages(dir);
    expect(res.files.map((f) => f.name)).toEqual(['a.png', 'b.JPG', 'c.webp', 'd.gif']);
    expect(res.files[0].size).toBe(9);
    expect(Buffer.from(res.files[0].data).toString()).toBe('png-bytes');
    expect(res.skipped).toEqual([{ name: 'empty.png', reason: 'файл пуст' }]);
  });

  it('отклоняет относительные пути, файлы и несуществующие папки', () => {
    const dir = tmpDir();
    expect(() => readFolderImages('relative/dir')).toThrow(/Некорректный путь/);
    expect(() => readFolderImages('')).toThrow(/Некорректный путь/);
    expect(() => readFolderImages(path.join(dir, 'missing'))).toThrow(/не найдена/);
    const file = path.join(dir, 'f.txt');
    fs.writeFileSync(file, 'x');
    expect(() => readFolderImages(file)).toThrow(/не является папкой/);
  });

  it('пустая папка возвращает пустые списки', () => {
    const dir = tmpDir();
    expect(readFolderImages(dir)).toEqual({ files: [], skipped: [] });
  });
});
