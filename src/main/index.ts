import { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { handleSaveMany } from './files';
import { readFolderImages } from './folders';

let mainWindow: BrowserWindow | null = null;

if (process.env.KADRFIT_USER_DATA) {
  app.setPath('userData', process.env.KADRFIT_USER_DATA);
}
app.setName('KadrFit');

const RENDERER_INDEX = path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html');
const PRELOAD_PATH = path.join(__dirname, '..', 'preload', 'index.js');
const DEV_ICON = path.join(__dirname, '..', '..', 'build', 'icon.ico');

function isTrustedSender(event: Electron.IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url || '';
  return url.startsWith('file://');
}

function registerIpc(): void {
  ipcMain.handle('dialog:chooseOutputDir', async (event) => {
    if (!isTrustedSender(event)) return { canceled: true };
    if (!mainWindow) return { canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Выберите папку для сохранения',
      buttonLabel: 'Сохранить сюда',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return { canceled: true };
    return { canceled: false, path: result.filePaths[0] };
  });

  ipcMain.handle('folder:pickImages', async (event) => {
    if (!isTrustedSender(event)) return { canceled: true };
    if (!mainWindow) return { canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Выберите папку с изображениями',
      buttonLabel: 'Обработать папку',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return { canceled: true };
    const dir = result.filePaths[0];
    try {
      const { files, skipped } = readFolderImages(dir);
      return { canceled: false, dir, files, skipped };
    } catch (exc) {
      const message = exc instanceof Error ? exc.message : 'Не удалось прочитать папку';
      return { canceled: false, dir, files: [], skipped: [], fatal: message };
    }
  });

  ipcMain.handle('files:saveMany', async (event, request: unknown) => {
    if (!isTrustedSender(event)) {
      return { saved: [], errors: [], fatal: 'Недоверенный источник запроса' };
    }
    try {
      return await handleSaveMany(request);
    } catch (exc) {
      const message = exc instanceof Error ? exc.message : 'Неизвестная ошибка';
      return { saved: [], errors: [], fatal: `Ошибка сохранения: ${message}` };
    }
  });

  ipcMain.handle('shell:openPath', async (event, targetPath: unknown) => {
    if (!isTrustedSender(event)) return 'Недоверенный источник запроса';
    if (typeof targetPath !== 'string' || !path.isAbsolute(targetPath)) {
      return 'Некорректный путь';
    }
    try {
      const stat = fs.statSync(targetPath);
      if (!stat.isDirectory() && !stat.isFile()) return 'Путь не найден';
    } catch {
      return 'Путь не найден';
    }
    return shell.openPath(targetPath);
  });

  ipcMain.handle('shell:showItemInFolder', async (event, targetPath: unknown) => {
    if (!isTrustedSender(event)) return false;
    if (typeof targetPath !== 'string' || !path.isAbsolute(targetPath)) return false;
    if (!fs.existsSync(targetPath)) return false;
    shell.showItemInFolder(targetPath);
    return true;
  });
}

function hardenSession(): void {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  // Полностью локальное приложение: любые внешние сетевые запросы отменяются.
  ses.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url || '';
    const allowed =
      url.startsWith('file://') ||
      url.startsWith('blob:') ||
      url.startsWith('data:') ||
      url.startsWith('devtools://') ||
      url.startsWith('chrome-extension://');
    callback({ cancel: !allowed });
  });
}

function buildMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'Файл',
      submenu: [{ role: 'close', label: 'Закрыть' }, { type: 'separator' }, { role: 'quit', label: 'Выход' }],
    },
    {
      label: 'Правка',
      submenu: [
        { role: 'undo', label: 'Отменить' },
        { role: 'redo', label: 'Повторить' },
        { type: 'separator' },
        { role: 'cut', label: 'Вырезать' },
        { role: 'copy', label: 'Копировать' },
        { role: 'paste', label: 'Вставить' },
        { role: 'selectAll', label: 'Выделить всё' },
      ],
    },
    {
      label: 'Вид',
      submenu: [
        { role: 'resetZoom', label: 'Обычный масштаб' },
        { role: 'zoomIn', label: 'Увеличить' },
        { role: 'zoomOut', label: 'Уменьшить' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Полный экран' },
      ],
    },
    {
      label: 'Окно',
      submenu: [
        { role: 'minimize', label: 'Свернуть' },
        {
          label: 'Развернуть',
          click: () => {
            if (!mainWindow) return;
            if (mainWindow.isMaximized()) mainWindow.unmaximize();
            else mainWindow.maximize();
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 960,
    minHeight: 660,
    show: false,
    title: 'KadrFit',
    icon: fs.existsSync(DEV_ICON) ? DEV_ICON : undefined,
    backgroundColor: '#0f1513',
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  const wc = mainWindow.webContents;
  wc.on('will-navigate', (event) => {
    event.preventDefault();
  });
  wc.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadFile(RENDERER_INDEX);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('ru.kadrfit.app');
    hardenSession();
    registerIpc();
    buildMenu();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
