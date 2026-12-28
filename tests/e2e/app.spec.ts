import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  closeApp,
  createFixtures,
  launchApp,
  readBmpSize,
  readGifSize,
  readPngSize,
  type Fixtures,
} from './helpers';

let fx: Fixtures;

test.beforeAll(async () => {
  const tmp = await launchApp();
  try {
    fx = await createFixtures(tmp.app, tmp.page);
  } finally {
    await closeApp(tmp);
  }
});

async function addFiles(page: Page, files: string[]): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(files);
}

async function commit(page: Page, testId: string, value: string): Promise<void> {
  const input = page.getByTestId(testId);
  await input.fill(value);
  await input.press('Enter');
}

test('запуск, заголовок, переключение тем, дефолтные настройки, нет ошибок консоли', async () => {
  const app = await launchApp();
  try {
    const { page } = app;
    await expect(page).toHaveTitle(/KadrFit/);
    await expect(page.getByRole('heading', { name: 'KadrFit' })).toBeVisible();
    await expect(page.getByTestId('dropzone')).toBeVisible();
    await expect(page.getByRole('button', { name: /Тема: как в системе/ })).toBeVisible();

    const html = page.locator('html');
    const initial = await html.getAttribute('data-theme');
    expect(['light', 'dark']).toContain(initial);

    await page.getByTestId('theme-toggle').click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await page.getByTestId('theme-toggle').click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('theme-toggle').click();
    const sysDark = await page.evaluate(() =>
      window.matchMedia('(prefers-color-scheme: dark)').matches
    );
    await expect(html).toHaveAttribute('data-theme', sysDark ? 'dark' : 'light');
    expect(await page.evaluate(() => localStorage.getItem('kadrfit.theme'))).toBe('system');

    await expect(page.getByTestId('mode-percent')).toBeChecked();
    await expect(page.getByTestId('percent-input')).toHaveValue('50');
    await expect(page.getByTestId('apply-button')).toBeDisabled();
    await expect(page.getByTestId('save-all-button')).toHaveCount(0);

    expect(app.consoleErrors).toEqual([]);
    expect(app.pageErrors).toEqual([]);
    expect(app.externalRequests).toEqual([]);
  } finally {
    await closeApp(app);
  }
});

test('добавление файлов, валидация, прогнозы размеров, режимы, пресеты и ограничения', async () => {
  const app = await launchApp();
  try {
    const { page } = app;
    const rows = page.getByTestId('file-row');

    await addFiles(page, [
      fx.widePng,
      fx.squareWebp,
      fx.picBmp,
      fx.animGif,
      fx.noteTxt,
    ]);
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId('file-count')).toHaveText('4');
    await expect(page.getByTestId('toast')).toContainText('note.txt');

    // дубликат не добавляется
    await addFiles(page, [fx.widePng]);
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId('toast').last()).toContainText('уже в списке');

    // повреждённый PNG отклоняется
    await addFiles(page, [fx.badPng]);
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId('toast').last()).toContainText('bad.png');

    const wideRow = rows.filter({ hasText: 'wide.png' });
    const squareRow = rows.filter({ hasText: 'square.webp' });
    const bmpRow = rows.filter({ hasText: 'pic.bmp' });
    const gifRow = rows.filter({ hasText: 'anim.gif' });

    await expect(wideRow).toContainText('1600×1200');
    await expect(squareRow).toContainText('1200×1200');
    await expect(bmpRow).toContainText('800×600');
    await expect(gifRow).toContainText('GIF');

    // по умолчанию 50%: прогнозы вдвое меньше
    await expect(wideRow.getByTestId('forecast')).toHaveText('→ 800×600');
    await expect(squareRow.getByTestId('forecast')).toHaveText('→ 600×600');
    await expect(bmpRow.getByTestId('forecast')).toHaveText('→ 400×300');
    await expect(gifRow.getByTestId('forecast')).toHaveText('→ 1×1');

    // переключение в пиксели: высота пересчиталась под первый файл 1600×1200
    await page.locator('label.segment', { hasText: 'Пиксели' }).click();
    await expect(page.getByTestId('width-input')).toHaveValue('1200');
    await expect(page.getByTestId('height-input')).toHaveValue('900');
    await expect(wideRow.getByTestId('forecast')).toHaveText('→ 1200×900');
    await expect(squareRow.getByTestId('forecast')).toHaveText('→ 1200×1200');

    // ввод ширины 800 → высота 600, у каждого файла свои пропорции
    await commit(page, 'width-input', '800');
    await expect(page.getByTestId('height-input')).toHaveValue('600');
    await expect(wideRow.getByTestId('forecast')).toHaveText('→ 800×600');
    await expect(squareRow.getByTestId('forecast')).toHaveText('→ 800×800');
    await expect(bmpRow.getByTestId('forecast')).toHaveText('→ 800×600');

    // ввод высоты 300 → ширина 400
    await commit(page, 'height-input', '300');
    await expect(page.getByTestId('width-input')).toHaveValue('400');

    // выключение пропорций: стороны независимы
    await page.getByTestId('aspect-lock').click();
    await expect(page.getByTestId('aspect-lock')).toHaveAttribute('aria-checked', 'false');
    await commit(page, 'width-input', '640');
    await expect(page.getByTestId('height-input')).toHaveValue('300');
    await expect(squareRow.getByTestId('forecast')).toHaveText('→ 640×300');

    // включение пропорций: последним изменялась ширина (640), высота подстраивается под неё
    await page.getByTestId('aspect-lock').click();
    await expect(page.getByTestId('aspect-lock')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('width-input')).toHaveValue('640');
    await expect(page.getByTestId('height-input')).toHaveValue('480');
    await expect(squareRow.getByTestId('forecast')).toHaveText('→ 640×640');

    // пресеты
    await page.getByTestId('preset-article').click();
    await expect(page.getByTestId('width-input')).toHaveValue('1200');
    await expect(page.getByTestId('height-input')).toHaveValue('900');
    await expect(page.getByTestId('aspect-lock')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('preset-article')).toHaveClass(/is-active/);

    await page.getByTestId('preset-cover').click();
    await expect(page.getByTestId('width-input')).toHaveValue('1200');
    await expect(page.getByTestId('height-input')).toHaveValue('630');
    await expect(page.getByTestId('aspect-lock')).toHaveAttribute('aria-checked', 'false');
    await expect(squareRow.getByTestId('forecast')).toHaveText('→ 1200×630');

    await page.getByTestId('preset-avatar-square').click();
    await expect(page.getByTestId('width-input')).toHaveValue('400');
    await expect(page.getByTestId('height-input')).toHaveValue('400');

    await page.getByTestId('preset-avatar-width').click();
    await expect(page.getByTestId('width-input')).toHaveValue('400');
    await expect(page.getByTestId('height-input')).toHaveValue('300');
    await expect(page.getByTestId('aspect-lock')).toHaveAttribute('aria-checked', 'true');

    // ограничения полей
    await commit(page, 'width-input', '999999');
    await expect(page.getByTestId('width-input')).toHaveValue('20000');
    await commit(page, 'width-input', '0');
    await expect(page.getByTestId('width-input')).toHaveValue('1');
    await commit(page, 'width-input', '-50');
    await expect(page.getByTestId('width-input')).toHaveValue('1');

    // проценты: кламп 1..1000
    await page.locator('label.segment', { hasText: 'Проценты' }).click();
    await expect(page.getByTestId('percent-input')).toHaveValue('50');
    await commit(page, 'percent-input', '5000');
    await expect(page.getByTestId('percent-input')).toHaveValue('1000');
    await commit(page, 'percent-input', '0');
    await expect(page.getByTestId('percent-input')).toHaveValue('1');
    await commit(page, 'percent-input', '25');
    await expect(page.getByTestId('percent-input')).toHaveValue('25');
    await expect(wideRow.getByTestId('forecast')).toHaveText('→ 400×300');

    // качество: кламп 10..100
    await commit(page, 'quality-input', '5');
    await expect(page.getByTestId('quality-input')).toHaveValue('10');
    await commit(page, 'quality-input', '150');
    await expect(page.getByTestId('quality-input')).toHaveValue('100');

    // сброс настроек
    await page.getByTestId('reset-settings').click();
    await expect(page.getByTestId('percent-input')).toHaveValue('50');
    await expect(wideRow.getByTestId('forecast')).toHaveText('→ 800×600');

    expect(app.consoleErrors).toEqual([]);
    expect(app.pageErrors).toEqual([]);
  } finally {
    await closeApp(app);
  }
});

test('обработка пачки, сохранение результатов, проверка форматов и коллизий имён', async () => {
  const app = await launchApp();
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-out-'));
  try {
    const { page } = app;
    const rows = page.getByTestId('file-row');

    await addFiles(page, [
      fx.widePng,
      fx.alphaPng,
      fx.squareWebp,
      fx.picBmp,
      fx.animGif,
      fx.cyrillicPng,
      fx.noisyJpg,
    ]);
    await expect(rows).toHaveCount(7);
    await expect(page.getByTestId('apply-button')).toBeEnabled();
    await expect(page.getByTestId('save-all-button')).toBeDisabled();

    await page.getByTestId('apply-button').click();
    await expect(rows.getByTestId('file-status').filter({ hasText: 'Готово' })).toHaveCount(7);
    await expect(page.getByTestId('apply-button')).toBeEnabled();

    const result = (name: string) => rows.filter({ hasText: name }).getByTestId('result-line');
    await expect(result('wide.png')).toContainText('800×600');
    await expect(result('wide.png')).toContainText('wide_800x600.png');
    await expect(result('alpha.png')).toContainText('alpha_50x50.png');
    await expect(result('square.webp')).toContainText('600×600');
    await expect(result('square.webp')).toContainText('square_600x600.webp');
    await expect(result('pic.bmp')).toContainText('pic_400x300.bmp');
    await expect(result('anim.gif')).toContainText('anim_1x1.gif');
    await expect(result('noisy.jpg')).toContainText('noisy_200x150.jpg');
    await expect(result('Фото объекта')).toContainText("Фото объекта & 'тест' (1)_160x120.png");

    // Подменяем системный диалог и shell в главном процессе для автотеста.
    await app.app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [dir],
      })) as unknown as typeof dialog.showOpenDialog;
    }, outDir);
    await app.app.evaluate(({ shell }) => {
      shell.openPath = async (target: string) => {
        (globalThis as Record<string, unknown>).__openedPath = target;
        return '';
      };
    });

    await page.getByTestId('save-all-button').click();
    await expect(page.getByTestId('save-banner')).toBeVisible();
    await expect(page.getByTestId('save-banner')).toContainText('Сохранено файлов: 7');
    await expect(page.getByTestId('save-banner')).toContainText(outDir);

    const expectedFiles = [
      'wide_800x600.png',
      'alpha_50x50.png',
      'square_600x600.webp',
      'pic_400x300.bmp',
      'anim_1x1.gif',
      "Фото объекта & 'тест' (1)_160x120.png",
      'noisy_200x150.jpg',
    ];
    for (const f of expectedFiles) {
      expect(fs.existsSync(path.join(outDir, f)), f).toBe(true);
    }

    // Размеры результатов
    expect(readPngSize(path.join(outDir, 'wide_800x600.png'))).toEqual({ width: 800, height: 600 });
    expect(readGifSize(path.join(outDir, 'anim_1x1.gif'))).toEqual({ width: 1, height: 1 });
    expect(
      fs.readFileSync(path.join(outDir, 'anim_1x1.gif')).subarray(0, 6).toString('latin1')
    ).toBe('GIF89a');
    expect(readBmpSize(path.join(outDir, 'pic_400x300.bmp'))).toEqual({ width: 400, height: 300 });
    const webp = fs.readFileSync(path.join(outDir, 'square_600x600.webp'));
    expect(webp.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(webp.subarray(8, 12).toString('latin1')).toBe('WEBP');

    const wideSize = await app.app.evaluate(
      ({ nativeImage }, p: string) => nativeImage.createFromPath(p).getSize(),
      path.join(outDir, 'wide_800x600.png')
    );
    expect(wideSize).toEqual({ width: 800, height: 600 });

    // PNG с прозрачностью сохраняет альфа-канал (центр прозрачный, угол непрозрачный)
    const alphaInfo = await app.app.evaluate(
      ({ nativeImage }, p: string) => {
        const img = nativeImage.createFromPath(p);
        const size = img.getSize();
        const bmp = img.toBitmap();
        const center = (25 * size.width + 25) * 4;
        return {
          width: size.width,
          centerAlpha: bmp[center + 3],
          cornerAlpha: bmp[3],
        };
      },
      path.join(outDir, 'alpha_50x50.png')
    );
    expect(alphaInfo).toEqual({ width: 50, centerAlpha: 0, cornerAlpha: 255 });

    // JPEG открывается и имеет нужные размеры
    const jpgSize = await app.app.evaluate(
      ({ nativeImage }, p: string) => nativeImage.createFromPath(p).getSize(),
      path.join(outDir, 'noisy_200x150.jpg')
    );
    expect(jpgSize).toEqual({ width: 200, height: 150 });

    // Повторное сохранение не перезаписывает файлы: появляются (1)
    await page.getByTestId('save-all-button').click();
    await expect
      .poll(() => fs.existsSync(path.join(outDir, 'wide_800x600 (1).png')))
      .toBe(true);
    await expect
      .poll(() => fs.existsSync(path.join(outDir, 'anim_1x1 (1).gif')))
      .toBe(true);
    expect(fs.existsSync(path.join(outDir, 'square_600x600 (1).webp'))).toBe(true);
    expect(fs.existsSync(path.join(outDir, 'wide_800x600.png'))).toBe(true);

    // Открытие папки
    await page.getByTestId('open-folder').click();
    await expect
      .poll(() => app.app.evaluate(() => (globalThis as Record<string, unknown>).__openedPath))
      .toBe(outDir);

    // Очистка списка
    await page.getByTestId('clear-files').click();
    await expect(page.getByTestId('dropzone')).toBeVisible();
    await expect(rows).toHaveCount(0);

    expect(app.consoleErrors).toEqual([]);
    expect(app.pageErrors).toEqual([]);
    expect(app.externalRequests).toEqual([]);
  } finally {
    await closeApp(app);
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('качество JPEG влияет на размер результата', async () => {
  const app = await launchApp();
  const dirLow = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-low-'));
  const dirHigh = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-high-'));
  try {
    const { page } = app;
    await addFiles(page, [fx.noisyJpg]);
    const row = page.getByTestId('file-row');
    await expect(row).toHaveCount(1);

    await app.app.evaluate(({ dialog }) => {
      (globalThis as Record<string, unknown>).__dialogPath = '';
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [(globalThis as Record<string, unknown>).__dialogPath as string],
      })) as unknown as typeof dialog.showOpenDialog;
    });

    await commit(page, 'quality-input', '20');
    await page.getByTestId('apply-button').click();
    await expect(row.getByTestId('result-line')).toContainText('noisy_200x150.jpg');
    await app.app.evaluate((_e, dir) => {
      (globalThis as Record<string, unknown>).__dialogPath = dir;
    }, dirLow);
    await page.getByTestId('save-all-button').click();
    await expect
      .poll(() => fs.existsSync(path.join(dirLow, 'noisy_200x150.jpg')))
      .toBe(true);

    await commit(page, 'quality-input', '95');
    await page.getByTestId('apply-button').click();
    // после повторной обработки результат очищается и заменяется новым
    await expect(row.getByTestId('result-line')).not.toContainText('сохранено');
    await app.app.evaluate((_e, dir) => {
      (globalThis as Record<string, unknown>).__dialogPath = dir;
    }, dirHigh);
    await page.getByTestId('save-all-button').click();
    await expect
      .poll(() => fs.existsSync(path.join(dirHigh, 'noisy_200x150.jpg')))
      .toBe(true);

    const low = fs.statSync(path.join(dirLow, 'noisy_200x150.jpg')).size;
    const high = fs.statSync(path.join(dirHigh, 'noisy_200x150.jpg')).size;
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(low);

    expect(app.consoleErrors).toEqual([]);
  } finally {
    await closeApp(app);
    fs.rmSync(dirLow, { recursive: true, force: true });
    fs.rmSync(dirHigh, { recursive: true, force: true });
  }
});

test('отмена диалога сохранения, длинное имя, удаление файла, доступность с клавиатуры', async () => {
  const app = await launchApp();
  const longName = `${'очень-длинное-имя-'.repeat(9)}файл.png`;
  const longPath = path.join(fx.dir, longName);
  fs.copyFileSync(fx.widePng, longPath);
  try {
    const { page } = app;
    await addFiles(page, [longPath]);
    const row = page.getByTestId('file-row');
    await expect(row).toHaveCount(1);

    // длинное имя не ломает раскладку
    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    expect(noOverflow).toBe(true);

    // клавиатура и подписи полей
    await page.locator('label.segment', { hasText: 'Пиксели' }).click();
    await expect(page.getByLabel('Ширина')).toBeVisible();
    await expect(page.getByLabel('Высота')).toBeVisible();
    await expect(page.getByRole('switch', { name: /Сохранять пропорции/ })).toBeVisible();
    await page.getByTestId('width-input').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('height-input')).toBeFocused();

    // применяем и отменяем диалог сохранения
    await page.getByTestId('apply-button').click();
    await expect(row.getByTestId('file-status')).toHaveText('Готово');
    await app.app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = (async () => ({
        canceled: true,
        filePaths: [],
      })) as unknown as typeof dialog.showOpenDialog;
    });
    await page.getByTestId('save-all-button').click();
    await expect(page.getByTestId('save-banner')).toHaveCount(0);
    await expect(page.getByTestId('toast')).toHaveCount(0);

    // удаление файла возвращает пустое состояние
    await page.getByTestId('remove-file').click();
    await expect(page.getByTestId('dropzone')).toBeVisible();
    await expect(row).toHaveCount(0);

    expect(app.consoleErrors).toEqual([]);
    expect(app.pageErrors).toEqual([]);
  } finally {
    await closeApp(app);
    try {
      fs.unlinkSync(longPath);
    } catch {
      // уже удалён
    }
  }
});

test('конвертация форматов: JPEG, WebP, BMP, PNG', async () => {
  const app = await launchApp();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-convert-'));
  const dirs: Record<'jpeg' | 'webp' | 'bmp' | 'png', string> = {
    jpeg: path.join(root, 'jpeg'),
    webp: path.join(root, 'webp'),
    bmp: path.join(root, 'bmp'),
    png: path.join(root, 'png'),
  };
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  try {
    const { page } = app;
    await addFiles(page, [fx.alphaPng]);
    const row = page.getByTestId('file-row');
    await expect(row).toHaveCount(1);
    await expect(page.getByTestId('output-format')).toHaveValue('original');
    await app.app.evaluate(({ dialog }) => {
      (globalThis as Record<string, unknown>).__dialogPath = '';
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [(globalThis as Record<string, unknown>).__dialogPath as string],
      })) as unknown as typeof dialog.showOpenDialog;
    });

    const cases: { choice: 'jpeg' | 'webp' | 'bmp' | 'png'; ext: string }[] = [
      { choice: 'jpeg', ext: 'jpg' },
      { choice: 'webp', ext: 'webp' },
      { choice: 'bmp', ext: 'bmp' },
      { choice: 'png', ext: 'png' },
    ];
    for (const c of cases) {
      await page.getByTestId('output-format').selectOption(c.choice);
      await expect(page.getByTestId('output-format')).toHaveValue(c.choice);
      await page.getByTestId('apply-button').click();
      await expect(row.getByTestId('result-line')).toContainText(`alpha_50x50.${c.ext}`);
      await app.app.evaluate((_e, dir) => {
        (globalThis as Record<string, unknown>).__dialogPath = dir;
      }, dirs[c.choice]);
      await page.getByTestId('save-all-button').click();
      const outPath = path.join(dirs[c.choice], `alpha_50x50.${c.ext}`);
      await expect.poll(() => fs.existsSync(outPath), { message: c.choice }).toBe(true);
    }

    const jpgInfo = await app.app.evaluate(
      ({ nativeImage }, p: string) => {
        const img = nativeImage.createFromPath(p);
        const size = img.getSize();
        const bmp = img.toBitmap();
        const c = (25 * size.width + 25) * 4;
        return { size, center: [bmp[c], bmp[c + 1], bmp[c + 2], bmp[c + 3]] };
      },
      path.join(dirs.jpeg, 'alpha_50x50.jpg')
    );
    expect(jpgInfo.size).toEqual({ width: 50, height: 50 });
    // прозрачный центр PNG при конвертации в JPEG залит белым
    expect(jpgInfo.center[0]).toBeGreaterThan(240);
    expect(jpgInfo.center[1]).toBeGreaterThan(240);
    expect(jpgInfo.center[2]).toBeGreaterThan(240);

    const webp = fs.readFileSync(path.join(dirs.webp, 'alpha_50x50.webp'));
    expect(webp.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(webp.subarray(8, 12).toString('latin1')).toBe('WEBP');

    const bmpPath = path.join(dirs.bmp, 'alpha_50x50.bmp');
    expect(fs.readFileSync(bmpPath).subarray(0, 2).toString('latin1')).toBe('BM');
    expect(readBmpSize(bmpPath)).toEqual({ width: 50, height: 50 });

    expect(readPngSize(path.join(dirs.png, 'alpha_50x50.png'))).toEqual({
      width: 50,
      height: 50,
    });
    expect(app.consoleErrors).toEqual([]);
  } finally {
    await closeApp(app);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('анимация GIF сохраняется, при конвертации берётся первый кадр', async () => {
  const app = await launchApp();
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-gif-'));
  try {
    const { page } = app;
    await addFiles(page, [fx.animatedGif]);
    const row = page.getByTestId('file-row');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('forecast')).toHaveText('→ 20×15');
    await page.getByTestId('apply-button').click();
    await expect(row.getByTestId('result-line')).toContainText('animated_20x15.gif');

    await app.app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [dir],
      })) as unknown as typeof dialog.showOpenDialog;
    }, outDir);
    await page.getByTestId('save-all-button').click();
    const gifPath = path.join(outDir, 'animated_20x15.gif');
    await expect.poll(() => fs.existsSync(gifPath)).toBe(true);
    const gifBytes = fs.readFileSync(gifPath);
    expect(gifBytes.subarray(0, 6).toString('latin1')).toBe('GIF89a');
    expect(readGifSize(gifPath)).toEqual({ width: 20, height: 15 });

    const decoded = await page.evaluate(async (b64: string) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const Dec = (globalThis as unknown as { ImageDecoder?: new (init: { data: ArrayBuffer; type: string }) => {
        tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
        completed: Promise<void>;
        decode: (o: { frameIndex: number }) => Promise<{ image: VideoFrame }>;
        close: () => void;
      } }).ImageDecoder;
      if (!Dec) return { error: 'no ImageDecoder' };
      const dec = new Dec({ data: bytes.buffer, type: 'image/gif' });
      await dec.tracks.ready;
      await dec.completed;
      const frameCount = dec.tracks.selectedTrack?.frameCount ?? 0;
      const colors: number[][] = [];
      let width = 0;
      let height = 0;
      for (let i = 0; i < frameCount; i += 1) {
        const { image } = await dec.decode({ frameIndex: i });
        width = image.displayWidth;
        height = image.displayHeight;
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const ctx = c.getContext('2d') as CanvasRenderingContext2D;
        ctx.drawImage(image as unknown as CanvasImageSource, 0, 0);
        const px = ctx.getImageData(10, 7, 1, 1).data;
        colors.push([px[0], px[1], px[2], px[3]]);
        image.close();
      }
      dec.close();
      return { frameCount, width, height, colors };
    }, gifBytes.toString('base64'));
    expect((decoded as { error?: string }).error).toBeUndefined();
    const info = decoded as { frameCount: number; width: number; height: number; colors: number[][] };
    expect(info.frameCount).toBe(2);
    expect(info.width).toBe(20);
    expect(info.height).toBe(15);
    // первый кадр — красный, второй — зелёный
    expect(info.colors[0][0]).toBeGreaterThan(200);
    expect(info.colors[0][1]).toBeLessThan(60);
    expect(info.colors[1][1]).toBeGreaterThan(140);
    expect(info.colors[1][0]).toBeLessThan(80);

    // Конвертация GIF → PNG: берётся первый кадр
    await page.getByTestId('output-format').selectOption('png');
    await page.getByTestId('apply-button').click();
    await expect(row.getByTestId('result-line')).toContainText('animated_20x15.png');
    expect(app.consoleErrors).toEqual([]);
  } finally {
    await closeApp(app);
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('режим «папка → папка»: замена списка, пакетная обработка и сохранение', async () => {
  const app = await launchApp();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-folder-'));
  const inDir = path.join(root, 'input');
  const outDir = path.join(root, 'output');
  fs.mkdirSync(inDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.copyFileSync(fx.widePng, path.join(inDir, 'photo1.png'));
  fs.copyFileSync(fx.alphaPng, path.join(inDir, 'photo2.png'));
  fs.copyFileSync(fx.noteTxt, path.join(inDir, 'readme.txt'));
  fs.mkdirSync(path.join(inDir, 'nested'));
  fs.copyFileSync(fx.squareWebp, path.join(inDir, 'nested', 'skip.webp'));
  try {
    const { page } = app;
    const rows = page.getByTestId('file-row');

    // Перед запуском «папка → папка» в списке есть посторонний файл — он должен замениться
    await addFiles(page, [fx.squareWebp]);
    await expect(rows).toHaveCount(1);

    await app.app.evaluate(({ dialog }) => {
      (globalThis as Record<string, unknown>).__dialogQueue = [];
      dialog.showOpenDialog = (async () => {
        const q = (globalThis as Record<string, unknown>).__dialogQueue as string[];
        const next = q.shift();
        return next
          ? { canceled: false, filePaths: [next] }
          : { canceled: true, filePaths: [] };
      }) as unknown as typeof dialog.showOpenDialog;
    });
    await app.app.evaluate((_e, dirs: string[]) => {
      (globalThis as Record<string, unknown>).__dialogQueue = dirs;
    }, [inDir, outDir]);

    await page.getByTestId('folder-process-button').click();
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: 'photo1.png' })).toHaveCount(1);
    await expect(rows.filter({ hasText: 'photo2.png' })).toHaveCount(1);
    await expect(rows.filter({ hasText: 'square.webp' })).toHaveCount(0);
    await expect(page.getByTestId('save-banner')).toContainText('Сохранено файлов: 2');

    const p1 = path.join(outDir, 'photo1_800x600.png');
    const p2 = path.join(outDir, 'photo2_50x50.png');
    await expect.poll(() => fs.existsSync(p1)).toBe(true);
    await expect.poll(() => fs.existsSync(p2)).toBe(true);
    expect(readPngSize(p1)).toEqual({ width: 800, height: 600 });
    expect(readPngSize(p2)).toEqual({ width: 50, height: 50 });
    // readme.txt и вложенная папка не попали в обработку
    expect(fs.readdirSync(outDir).sort()).toEqual(['photo1_800x600.png', 'photo2_50x50.png']);
    expect(app.consoleErrors).toEqual([]);
  } finally {
    await closeApp(app);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('безопасность: CSP, сеть, навигация, popup, IPC и мост preload', async () => {
  const app = await launchApp();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kadrfit-sec-'));
  try {
    const { page } = app;

    const csp = await page.evaluate(
      () =>
        document
          .querySelector('meta[http-equiv="Content-Security-Policy"]')
          ?.getAttribute('content') || ''
    );
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain('unsafe-eval');

    // renderer не имеет доступа к Node.js
    expect(await page.evaluate(() => typeof (window as unknown as Record<string, unknown>).require)).toBe(
      'undefined'
    );
    expect(await page.evaluate(() => typeof (window as unknown as Record<string, unknown>).process)).toBe(
      'undefined'
    );
    expect(
      await page.evaluate(() => Object.keys(window.kadrFit).sort())
    ).toEqual([
      'chooseOutputDir',
      'openPath',
      'pickFolderImages',
      'saveMany',
      'showItemInFolder',
    ]);

    // сеть недоступна
    const fetchResult = await page.evaluate(async () => {
      try {
        await fetch('https://example.com/');
        return 'resolved';
      } catch {
        return 'blocked';
      }
    });
    expect(fetchResult).toBe('blocked');

    // всплывающие окна заблокированы
    const popupNull = await page.evaluate(() => window.open('https://example.com/') === null);
    expect(popupNull).toBe(true);
    expect(app.app.windows().length).toBe(1);

    // навигация на внешний URL заблокирована
    const urlBefore = page.url();
    await page.evaluate(() => {
      window.location.href = 'https://example.com/';
    });
    await page.waitForTimeout(400);
    expect(page.url()).toBe(urlBefore);

    // IPC: path traversal отклоняется, валидный файл сохраняется
    const response = await page.evaluate(async (dir) => {
      return window.kadrFit.saveMany({
        dir,
        files: [
          { fileName: '../evil.png', data: new ArrayBuffer(1) },
          { fileName: '..\\evil.png', data: new ArrayBuffer(1) },
          { fileName: 'CON.png', data: new ArrayBuffer(1) },
          { fileName: 'ok.png', data: new ArrayBuffer(1) },
        ],
      });
    }, tmpDir);
    expect(response.saved.map((s) => s.fileName)).toEqual(['ok.png']);
    expect(response.errors).toHaveLength(3);
    expect(fs.existsSync(path.join(tmpDir, 'ok.png'))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, '..', 'evil.png'))).toBe(false);

    // IPC: некорректный payload
    const bad = await page.evaluate(() => window.kadrFit.saveMany(null as never));
    expect(bad.fatal).toBeTruthy();
    expect(bad.saved).toEqual([]);

    // IPC: относительные пути для shell отклоняются
    expect(await page.evaluate(() => window.kadrFit.openPath('relative/path'))).toContain(
      'Некорректный'
    );
    expect(await page.evaluate(() => window.kadrFit.showItemInFolder('relative/path'))).toBe(
      false
    );

    // внешних сетевых запросов не было
    expect(app.externalRequests).toEqual([]);
    expect(app.pageErrors).toEqual([]);
  } finally {
    await closeApp(app);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
