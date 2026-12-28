# Архитектура: KadrFit (пересборка функций страницы изменения размера)

## Стек

| слой | выбор | почему |
| --- | --- | --- |
| интерфейс | Electron 45 + React 19 + TypeScript + Vite | Node уже установлен; Canvas API для изображений; сборка под Windows |
| база данных | нет (состояние в памяти renderer) | локальный инструмент без аккаунтов и истории |
| аутентификация | нет | нет сети и аккаунтов |
| платежи | нет | бесплатный локальный инструмент |
| почта | нет | не требуется |
| фоновые задачи | последовательная обработка файлов в renderer | без фоновых процессов ОС |
| хостинг / распространение | NSIS-установщик и portable-сборка (electron-builder) | локальная установка на Windows |

## Схема данных

Таблиц: 0. Правила доступа: IPC allowlist и проверка payload в main-процессе.

```ts
SourceFile { id, file, name, format, size, width, height, previewUrl, status, error?, notice?, result? }
ResizeSettings { mode, width, height, lockAspect, lastEdited, percent, quality, presetId, outputFormat }
ResizeResult { blob, width, height, size, fileName, savedPath? }
DetectedFormat { kind, inputMime, outputMime, outputExt, label, lossy }
TargetFormat { mime, ext, lossy } // результат resolveTargetFormat(format, outputFormat)
```

## IPC (вместо HTTP API)

| канал | что делает | кто может | вход | выход | поток |
| --- | --- | --- | --- | --- | --- |
| `dialog:chooseOutputDir` | выбор папки сохранения | renderer (file://) | — | `{canceled, path?}` | F01 |
| `folder:pickImages` | выбор исходной папки и чтение изображений верхнего уровня (whitelist, лимиты 500 файлов / 512 МБ / 200 МБ) | renderer (file://) | — | `{canceled, dir?, files?:{name,data,size}[], skipped?, fatal?}` | F01 |
| `files:saveMany` | запись результатов, уникальные имена | renderer (file://) | `{dir, files:[{fileName, data}]}` | `{saved, errors, fatal?}` | F01 |
| `shell:openPath` | открыть папку в проводнике | renderer (file://) | абсолютный путь | текст ошибки или `''` | F01 |
| `shell:showItemInFolder` | показать файл в проводнике | renderer (file://) | абсолютный путь | boolean | F01 |

Входящие/исходящие webhook: нет. Фоновые задачи: нет.

## Места, где легко обжечься

- часовые пояса: не применимо;
- идемпотентность: повторное сохранение создаёт `имя (1).ext` через атомарный флаг `wx`;
- гонки: последовательная обработка, кнопки блокируются на время обработки;
- память: лимит 20000 px на сторону, последовательная обработка, закрытие `ImageBitmap`;
- файловая система: проверка базового имени (без `/`, `\`, `..`, NUL, зарезервированных
  имён Windows), папка только из системного диалога;
- безопасность Electron: `contextIsolation`, `sandbox`, отключён `nodeIntegration`,
  CSP без `unsafe-eval` и `connect-src 'none'`, блокировка навигации/popup/сети;
- форматы: BMP кодируется собственным 24-битным кодировщиком; GIF в режиме «как в
  исходном» сохраняет анимацию (WebCodecs `ImageDecoder` + `gifenc`), при конвертации
  берётся первый кадр; JPEG/WebP — через `canvas.convertToBlob` с качеством; формат
  результата выбирается в настройках (`original` / `png` / `jpeg` / `webp` / `bmp`).

## Порядок сборки

1. Вертикальный срез: добавление файла → процент/пиксели → обработка → сохранение.
2. Обязательные функции (must): загрузка, список, оба метода, пропорции, локальность,
   сохранение, пакетная обработка.
3. Желательные (should): форматы, рекомендации/пресеты, качество, папка, прогресс, ошибки.
4. Исправления и удобства: темы, клавиатурная доступность, обработка коллизий имён.
