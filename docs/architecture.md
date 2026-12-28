# Архитектура KadrFit

## 1. Общая схема

```
┌──────────────────────────── Electron ────────────────────────────┐
│                                                                  │
│  Renderer (React + TS, sandbox, contextIsolation)                │
│  ┌───────────────┐   ┌────────────────┐   ┌──────────────────┐  │
│  │ UI-компоненты │──▶│ state (useReducer) │──▶│ resize engine   │  │
│  │ DropZone      │   │ files, settings │   │ Canvas/Offscreen │  │
│  │ SettingsPanel │   │ results, errors │   │ createImageBitmap│  │
│  │ FileList      │   └────────────────┘   └──────────────────┘  │
│  └───────┬───────┘                                               │
│          │ window.kadrFit (preload contextBridge)               │
└──────────┼───────────────────────────────────────────────────────┘
           │ IPC (ipcRenderer.invoke, allowlist каналов)
┌──────────▼───────────────────────────────────────────────────────┐
│  Main process (Node.js, TypeScript → CJS)                        │
│  • BrowserWindow (sandbox, contextIsolation, CSP)                │
│  • dialog.showOpenDialog — выбор папки сохранения                │
│  • fs.writeFile — запись Buffer в выбранную папку                │
│  • fs.mkdir / уникальные имена файлов                            │
│  • shell.openPath — открыть папку                                │
└──────────────────────────────────────────────────────────────────┘
```

## 2. Структура каталогов

```
formater/
  package.json
  vite.config.mts / vitest.config.mts / playwright.config.ts
  tsconfig.json / tsconfig.node.json
  index.html                     CSP, корневой контейнер
  scripts/
    make-icon.js                 генерация build/icon.png и build/icon.ico
    screenshot.js                скриншоты для docs/screenshots
    smoke-packaged.js            дымовой тест упакованной сборки
  build/                         icon.png, icon.ico
  src/
    shared/
      ipc.ts                     типы IPC-контракта
      fileNames.ts               валидация имён, уникальные имена, имя результата
    main/
      index.ts                   окно, безопасность, меню, IPC-обработчики
      files.ts                   prepareSaveRequest, saveFilesToDir, handleSaveMany
      folders.ts                 readFolderImages (папка → папка, лимиты)
    preload/
      index.ts                   contextBridge API (5 методов)
      index.d.ts                 глобальные типы window.kadrFit
    renderer/
      main.tsx / App.tsx / vite-env.d.ts
      hooks/useTheme.ts          системная/светлая/тёмная тема + localStorage
      styles/tokens.css          дизайн-токены двух тем
      styles/app.css             стили и адаптив
      components/
        DropZone.tsx             зона выбора файлов
        SettingsPanel.tsx        метод, поля, пропорции, пресеты, качество
        FilesPanel.tsx           список файлов, прогресс, результаты, сохранение
        NumberField.tsx          числовое поле с клампингом
        Icon.tsx / Logo.tsx      собственные SVG-иконки и логотип
      gifenc.d.ts                типы для gifenc
      lib/
        resize.ts                computeOutputSize, clamp, formatBytes
        presets.ts               PRESETS, applyPreset
        files.ts                 detectFormat, resolveTargetFormat, ACCEPT_ATTR, fileKey
        bmp.ts                   encodeBmp (24-битный BMP)
        gif.ts                   encodeGifFrames (gifenc: палитра, LZW, задержки)
        processImage.ts          makeThumbnail, processImage (Canvas/ImageDecoder/GIF)
        types.ts
      state/
        appReducer.ts            файлы, настройки, обработка, сохранение
  tests/
    unit/*.test.ts               vitest: расчёты, пресеты, имена, BMP, reducer, main/files
    e2e/helpers.ts / app.spec.ts Playwright Electron: UI, обработка, сохранение, безопасность
  replica/                       артефакты replica-skill (исключена из sweep)
  docs/                          требования, ADR, архитектура, security, test-plan, отчёты
```

## 3. Модель данных (renderer state)

```ts
type ResizeMode = 'pixels' | 'percent';
type OutputFormat = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/bmp' | 'image/gif';
type OutputFormatChoice = 'original' | 'png' | 'jpeg' | 'webp' | 'bmp';

interface DetectedFormat {
  kind: 'png' | 'jpeg' | 'webp' | 'bmp' | 'gif';
  inputMime: string;
  outputMime: OutputFormat;   // gif -> image/gif (анимация сохраняется)
  outputExt: string;          // gif -> gif
  label: string;
  lossy: boolean;             // true для jpeg/webp
}

interface TargetFormat {
  mime: OutputFormat;         // итоговый формат после выбора пользователя
  ext: string;
  lossy: boolean;
}

interface SourceFile {
  id: string;
  file: File;
  name: string;
  format: DetectedFormat;
  size: number;
  width: number;              // исходная ширина (после EXIF-ориентации)
  height: number;
  previewUrl: string;         // blob: URL миниатюры
  status: 'ready' | 'processing' | 'done' | 'error';
  error?: string;
  notice?: string;            // например, предупреждение > 50 МБ
  result?: ResizeResult;
}

interface ResizeSettings {
  mode: ResizeMode;
  width: number;              // 1..20000, режим pixels
  height: number;             // 1..20000, режим pixels
  lockAspect: boolean;        // по умолчанию true
  lastEdited: 'width' | 'height';
  percent: number;            // 1..1000 (по умолчанию 50)
  quality: number;            // 10..100 (JPEG/WebP, по умолчанию 92)
  presetId: string | null;
  outputFormat: OutputFormatChoice; // 'original' | 'png' | 'jpeg' | 'webp' | 'bmp'
}

interface ResizeResult {
  blob: Blob;
  width: number;
  height: number;
  size: number;
  fileName: string;           // имя_ШxВ.ext
  savedPath?: string;
}
```

Настройки применяются ко всей пачке (как в референсе). В режиме «Пиксели»:
- `lockAspect = true`: пользователь задаёт width и/или height; для каждого файла вторая
  сторона считается от его исходных пропорций. Если заданы обе стороны и они не
  соответствуют пропорциям файла, приоритет у последнего изменённого поля (UI сразу
  пересчитывает второе поле по пропорциям первого файла, а для остальных файлов
  масштабирует по ширине). Точная формула:
  - задан width (последний изменён): `outW = clamp(width)`, `outH = round(outW * srcH / srcW)`;
  - задан height (последний изменён): `outH = clamp(height)`, `outW = round(outH * srcW / srcH)`.
  Флаг `lastEdited: 'width' | 'height'` хранится в состоянии.
- `lockAspect = false`: все файлы получают одинаковые `outW = width`, `outH = height`.

В режиме «Проценты»: `outW = max(1, round(srcW * percent / 100))`,
`outH = max(1, round(srcH * percent / 100))`.

Ограничения: `1 <= outW,outH <= 20000`; `1 <= percent <= 1000` (ползунок 1..300,
поле допускает до 1000); `quality 10..100`.

## 4. IPC-контракт (allowlist)

| Канал | Payload | Ответ | Назначение |
|---|---|---|---|
| `dialog:chooseOutputDir` | — | `{ canceled: boolean; path?: string }` | Выбор папки сохранения |
| `folder:pickImages` | — (путь только из системного диалога) | `{ canceled, dir?, files?: {name,data,size}[], skipped?: {name,reason}[], fatal? }` | Выбор исходной папки и чтение изображений верхнего уровня (500 файлов / 512 МБ / 200 МБ на файл) |
| `files:saveMany` | `{ dir: string; files: { fileName: string; data: ArrayBuffer }[] }` | `{ saved: {index,fileName,path}[], errors: {index,fileName,message}[], fatal?: string }` | Сохранение результатов, уникальные имена при коллизии |
| `shell:openPath` | `path: string` | `string` (пустая строка — успех) | Открыть папку в проводнике |
| `shell:showItemInFolder` | `path: string` | `boolean` | Показать файл в проводнике |

Проверки в main:
- payload — объект ожидаемой формы; `dir` должен быть абсолютным путём, существующей
  директорией; `fileName` — только базовое имя (без `/`, `\`, `..`, NUL, управляющих
  символов, зарезервированных имён Windows); `data` — `ArrayBuffer`/view, 1 байт..512 МБ.
- запись атомарная через `fs.writeFile(..., { flag: 'wx' })`; при коллизии имя получает
  суффикс ` (1)`, ` (2)` и т.д.
- главное окно не навигируется по внешним URL; `setWindowOpenHandler` → `deny`;
  `will-attach-webview` → `preventDefault`; все сетевые запросы кроме `file:`, `blob:`,
  `data:` отменяются в `session.webRequest.onBeforeRequest`; разрешения запрещены.
- IPC-обработчики принимают запросы только от `file://`.

## 5. Поток обработки

1. Пользователь добавляет файлы → `detectFormat` проверяет расширение/MIME → `createImageBitmap`
   читает реальные размеры (с учётом EXIF-ориентации) → `makeThumbnail` делает миниатюру
   → в state добавляется `SourceFile`; дубликаты и повреждённые файлы отклоняются.
2. Изменение настроек → pure-функция `computeOutputSize(src, settings)` пересчитывает
   прогноз размеров для каждого файла. В режиме «Пиксели» с пропорциями приоритет у
   `lastEdited`; при клампинге к 20000 px пропорции сохраняются.
3. «Применить размер» → для каждого файла последовательно:
   - целевой формат: `resolveTargetFormat(source.format, settings.outputFormat)`;
   - если цель `image/gif` (GIF + «как в исходном»): `ImageDecoder` декодирует кадры →
     каждый кадр масштабируется Canvas → `encodeGifFrames` (gifenc) с задержками →
     Blob `image/gif` (fallback — первый кадр как одиночный GIF);
   - иначе: `createImageBitmap` → `OffscreenCanvas` → белый фон для JPEG/BMP →
     `drawImage` с `imageSmoothingQuality = 'high'` → для BMP `encodeBmp`, иначе
     `convertToBlob({ type, quality })`;
   - `ResizeResult`; статус и прогресс обновляются по мере готовности.
4. «Сохранить все» → диалог выбора папки → IPC `files:saveMany` → запись с уникальными
   именами → показ итога и кнопка «Открыть папку».
5. «Сохранить» у одного файла → последняя выбранная папка (или диалог при первом сохранении).
6. «Обработать папку…» → IPC `folder:pickImages` (диалог + чтение папки) → замена списка
   файлов → диалог выходной папки → `runProcessing` → `persistResults` в выходную папку.

## 6. Обработка ошибок

- Неподдерживаемый тип / повреждённый файл при добавлении → уведомление (toast) + запись
  в сводке «пропущено N файлов», список не меняется.
- Ошибка декодирования/кодирования при ресайзе → статус `error` у файла с текстом;
  остальные файлы продолжают обрабатываться.
- Ошибка записи (нет прав, занятый файл) → ошибка в ответе IPC, показывается пользователю;
  частично сохранённые файлы перечисляются.
- Отсутствие прав на папку/отмена диалога — не ошибка, состояние не меняется.

## 7. Безопасность и приватность

- CSP в `index.html`:
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`.
  (`frame-ancestors` не используется: в `<meta>` Chromium игнорирует её и пишет предупреждение в консоль.)
- Никаких `fetch`/`XMLHttpRequest`/внешних шрифтов/картинок; шрифты — системные.
  Дополнительно все не-локальные запросы отменяются в main-процессе (`onBeforeRequest`).
- `webPreferences`: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`,
  `webSecurity: true`, `allowRunningInsecureContent: false`, `webviewTag: false`.
- Навигация, `window.open` и `<webview>` запрещены; запросы разрешений отклоняются.
- Preload экспортирует только `chooseOutputDir`, `pickFolderImages`, `saveMany`, `openPath`, `showItemInFolder`.
- Зависимости: runtime — `react`, `react-dom`, `gifenc` (MIT, 0 зависимостей); dev — Electron/Vite/TS/Playwright/Vitest/electron-builder.
- Секреты отсутствуют; `.env` не используется.

## 8. Производительность

- Последовательная обработка (по одному файлу) с `await` между шагами и обновлением
  прогресса; UI не блокируется на длительное время.
- Миниатюры: `createImageBitmap(file, { resizeWidth: 160, resizeQuality: 'low' })` для
  превью, чтобы не держать полноразмерные bitmap в списке.
- Blob-результаты освобождаются при удалении файла/очистке списка (`URL.revokeObjectURL`).
- Ограничение размеров результата (20000 px) защищает от чрезмерного выделения памяти.

## 9. Сборка и релиз

- `npm run build` — сборка renderer (Vite) + main/preload (tsc → `dist-electron`).
- `npm start` / `npm run dev` — сборка и запуск Electron с собранным renderer.
- `npm run test:unit` — vitest (56 тестов); `npm run test:e2e` — Playwright Electron (9 тестов).
- `npm run icon` — перегенерация иконки из `scripts/make-icon.js`.
- `npm run dist` — electron-builder: `release/KadrFit-1.2.0-setup.exe` (NSIS) и
  `release/KadrFit-1.2.0-portable.exe`, плюс `release/win-unpacked/`.
- `node scripts/smoke-packaged.js` — дымовой тест упакованного `KadrFit.exe`.
