import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent as ReactDragEvent,
  type JSX,
} from 'react';
import { FilesPanel } from './components/FilesPanel';
import { Icon } from './components/Icon';
import { Logo } from './components/Logo';
import { SettingsPanel } from './components/SettingsPanel';
import { useTheme } from './hooks/useTheme';
import { ACCEPT_ATTR, MAX_FILE_BYTES_WARN, detectFormat, fileKey } from './lib/files';
import { makeThumbnail, processImage } from './lib/processImage';
import type {
  ResizeResult,
  ResizeSettings,
  SourceFile,
  Toast,
  ToastKind,
} from './lib/types';
import { appReducer, initialState } from './state/appReducer';

function baseName(p: string): string {
  return p.split(/[\\/]/).pop() || p;
}

export function App(): JSX.Element {
  const [state, dispatch] = useReducer(appReducer, initialState);
  const { settings, files, processing, progress } = state;
  const { pref: themePref, cycle: cycleTheme } = useTheme();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<SourceFile[]>(files);
  const settingsRef = useRef(settings);
  const processingRef = useRef(processing);
  const [lastSaveDir, setLastSaveDir] = useState<string | null>(null);
  const lastSaveDirRef = useRef<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    processingRef.current = processing;
  }, [processing]);

  // Освобождаем blob-URL миниатюр при размонтировании.
  useEffect(() => {
    return () => {
      for (const f of filesRef.current) URL.revokeObjectURL(f.previewUrl);
    };
  }, []);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastIdRef = useRef(0);
  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);
  const pushToast = useCallback((kind: ToastKind, text: string, ttl = 6000) => {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, ttl);
  }, []);

  const prepareSourceFiles = useCallback(
    async (
      incoming: File[],
      existingKeys: Set<string>
    ): Promise<{ added: SourceFile[]; rejected: string[] }> => {
      const rejected: string[] = [];
      const added: SourceFile[] = [];
      for (const file of incoming) {
        if (!file.size) {
          rejected.push(`${file.name}: файл пуст`);
          continue;
        }
        const key = fileKey(file);
        if (existingKeys.has(key)) {
          rejected.push(`${file.name}: уже в списке`);
          continue;
        }
        const format = detectFormat(file.name, file.type);
        if (!format) {
          rejected.push(`${file.name}: неподдерживаемый формат`);
          continue;
        }
        let bitmap: ImageBitmap;
        try {
          bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch {
          rejected.push(`${file.name}: не удалось прочитать изображение`);
          continue;
        }
        try {
          const thumbBlob = await makeThumbnail(bitmap);
          const previewUrl = URL.createObjectURL(thumbBlob);
          added.push({
            id: crypto.randomUUID(),
            file,
            name: file.name,
            format,
            size: file.size,
            width: bitmap.width,
            height: bitmap.height,
            previewUrl,
            status: 'ready',
            notice:
              file.size > MAX_FILE_BYTES_WARN
                ? 'Файл больше 50 МБ — обработка может занять время'
                : undefined,
          });
          existingKeys.add(key);
        } catch {
          rejected.push(`${file.name}: не удалось создать миниатюру`);
        } finally {
          bitmap.close();
        }
      }
      return { added, rejected };
    },
    []
  );

  const addFiles = useCallback(
    async (incoming: File[]) => {
      if (processingRef.current || incoming.length === 0) return;
      const existingKeys = new Set(filesRef.current.map((f) => fileKey(f.file)));
      const { added, rejected } = await prepareSourceFiles(incoming, existingKeys);
      if (added.length) dispatch({ type: 'ADD_FILES', files: added });
      if (rejected.length) {
        const text =
          rejected.length === 1
            ? rejected[0]
            : `Не добавлено файлов: ${rejected.length}. ${rejected.slice(0, 3).join('; ')}${rejected.length > 3 ? '…' : ''}`;
        pushToast('error', text, 8000);
      }
    },
    [prepareSourceFiles, pushToast]
  );

  // Глобальный drag-and-drop по всему окну.
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types || []).includes('Files');
    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (processingRef.current) return;
      dragDepthRef.current += 1;
      setIsDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = processingRef.current ? 'none' : 'copy';
      }
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);
      if (processingRef.current) return;
      const dropped = e.dataTransfer?.files;
      if (dropped && dropped.length > 0) void addFiles(Array.from(dropped));
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [addFiles]);

  const chooseFiles = useCallback(() => {
    if (!processingRef.current) fileInputRef.current?.click();
  }, []);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []);
    e.target.value = '';
    void addFiles(list);
  };

  const removeFile = useCallback((id: string) => {
    const target = filesRef.current.find((f) => f.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    dispatch({ type: 'REMOVE_FILE', id });
  }, []);

  const clearFiles = useCallback(() => {
    for (const f of filesRef.current) URL.revokeObjectURL(f.previewUrl);
    dispatch({ type: 'CLEAR_FILES' });
  }, []);

  const runProcessing = useCallback(
    async (list: SourceFile[], snapshot: ResizeSettings): Promise<Map<string, ResizeResult>> => {
      const results = new Map<string, ResizeResult>();
      if (!list.length) return results;
      processingRef.current = true;
      dispatch({ type: 'PROCESS_START' });
      for (let i = 0; i < list.length; i += 1) {
        const f = list[i];
        dispatch({ type: 'PROCESS_PROGRESS', current: i + 1 });
        try {
          const result = await processImage(
            {
              file: f.file,
              name: f.name,
              width: f.width,
              height: f.height,
              format: f.format,
            },
            snapshot
          );
          results.set(f.id, result);
          dispatch({ type: 'FILE_DONE', id: f.id, result });
        } catch (exc) {
          const message = exc instanceof Error ? exc.message : 'Неизвестная ошибка';
          dispatch({ type: 'FILE_ERROR', id: f.id, error: message });
        }
        // Даём интерфейсу перерисовать прогресс между файлами.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
      dispatch({ type: 'PROCESS_END' });
      processingRef.current = false;
      return results;
    },
    []
  );

  const handleApply = useCallback(async () => {
    if (processingRef.current) return;
    const list = [...filesRef.current];
    if (list.length === 0) return;
    const snapshot = { ...settingsRef.current };
    await runProcessing(list, snapshot);
  }, [runProcessing]);

  const persistResults = useCallback(
    async (items: { id: string; result: ResizeResult }[], dir: string) => {
      if (items.length === 0) return;
      const payloadFiles = await Promise.all(
        items.map(async (it) => ({
          fileName: it.result.fileName,
          data: await it.result.blob.arrayBuffer(),
        }))
      );
      let response;
      try {
        response = await window.kadrFit.saveMany({ dir, files: payloadFiles });
      } catch (exc) {
        const msg = exc instanceof Error ? exc.message : 'неизвестная ошибка';
        pushToast('error', `Не удалось сохранить файлы: ${msg}`, 8000);
        return;
      }
      if (response.fatal) {
        pushToast('error', response.fatal, 8000);
        return;
      }
      const savedMap: Record<string, string> = {};
      for (const s of response.saved) {
        const target = items[s.index];
        if (target) savedMap[target.id] = s.path;
      }
      if (Object.keys(savedMap).length > 0) {
        dispatch({ type: 'MARK_SAVED', saved: savedMap });
      }
      if (response.errors.length > 0) {
        pushToast(
          'error',
          `Не сохранено файлов: ${response.errors.length}. ${response.errors[0].message}`,
          8000
        );
      }
      if (response.saved.length > 0) {
        const text =
          response.saved.length === 1
            ? `Файл сохранён: ${baseName(response.saved[0].fileName)}`
            : `Сохранено файлов: ${response.saved.length}`;
        pushToast('success', text, 5000);
      }
    },
    [pushToast]
  );

  const saveIds = useCallback(
    async (ids: string[], chooseFolder: boolean) => {
      const list = filesRef.current.filter((f) => ids.includes(f.id) && f.result);
      if (list.length === 0) return;
      let dir = lastSaveDirRef.current;
      if (chooseFolder || !dir) {
        const chosen = await window.kadrFit.chooseOutputDir();
        if (chosen.canceled || !chosen.path) return;
        dir = chosen.path;
        lastSaveDirRef.current = dir;
        setLastSaveDir(dir);
      }
      await persistResults(
        list.map((f) => ({ id: f.id, result: f.result as ResizeResult })),
        dir
      );
    },
    [persistResults]
  );

  const handleSaveAll = useCallback(() => {
    const ids = filesRef.current
      .filter((f) => f.status === 'done' && f.result)
      .map((f) => f.id);
    void saveIds(ids, true);
  }, [saveIds]);

  const handleSaveOne = useCallback(
    (id: string) => {
      void saveIds([id], false);
    },
    [saveIds]
  );

  const handleOpenFolder = useCallback(() => {
    if (!lastSaveDirRef.current) return;
    void window.kadrFit.openPath(lastSaveDirRef.current).then((err) => {
      if (err) pushToast('error', `Не удалось открыть папку: ${err}`, 6000);
    });
  }, [pushToast]);

  const handleProcessFolder = useCallback(async () => {
    if (processingRef.current) return;
    let picked;
    try {
      picked = await window.kadrFit.pickFolderImages();
    } catch (exc) {
      const msg = exc instanceof Error ? exc.message : 'неизвестная ошибка';
      pushToast('error', `Не удалось выбрать папку: ${msg}`, 8000);
      return;
    }
    if (picked.canceled) return;
    if (picked.fatal) {
      pushToast('error', picked.fatal, 8000);
      return;
    }
    const payloads = picked.files || [];
    if (payloads.length === 0) {
      pushToast('error', 'В выбранной папке нет поддерживаемых изображений.', 7000);
      return;
    }
    const fileObjs = payloads.map((p) => {
      const fmt = detectFormat(p.name);
      return new File([p.data], p.name, { type: fmt?.inputMime || '' });
    });
    const { added, rejected } = await prepareSourceFiles(fileObjs, new Set());
    if (added.length === 0) {
      pushToast('error', rejected[0] || 'Не удалось добавить изображения из папки', 8000);
      return;
    }

    // Заменяем текущий список файлами из папки.
    for (const old of filesRef.current) URL.revokeObjectURL(old.previewUrl);
    filesRef.current = added;
    dispatch({ type: 'CLEAR_FILES' });
    dispatch({ type: 'ADD_FILES', files: added });

    const skippedMessages = [
      ...rejected,
      ...(picked.skipped || []).map((s) => `${s.name}: ${s.reason}`),
    ];
    if (skippedMessages.length > 0) {
      pushToast(
        'info',
        `Пропущено файлов: ${skippedMessages.length}. ${skippedMessages.slice(0, 2).join('; ')}${skippedMessages.length > 2 ? '…' : ''}`,
        7000
      );
    }

    // Даём React применить настройки, пересчитанные под первый файл папки.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 30));

    const chosen = await window.kadrFit.chooseOutputDir();
    if (chosen.canceled || !chosen.path) return;
    lastSaveDirRef.current = chosen.path;
    setLastSaveDir(chosen.path);

    const results = await runProcessing(added, { ...settingsRef.current });
    const items = added
      .filter((f) => results.has(f.id))
      .map((f) => ({ id: f.id, result: results.get(f.id) as ResizeResult }));
    if (items.length > 0) await persistResults(items, chosen.path);
  }, [prepareSourceFiles, pushToast, runProcessing, persistResults]);

  const themeLabel =
    themePref === 'system'
      ? 'Тема: как в системе'
      : themePref === 'light'
        ? 'Тема: светлая'
        : 'Тема: тёмная';
  const themeIcon = themePref === 'system' ? 'monitor' : themePref === 'light' ? 'sun' : 'moon';
  const themeShort =
    themePref === 'system' ? 'Система' : themePref === 'light' ? 'Светлая' : 'Тёмная';

  return (
    <div
      className="app"
      onDragOver={(e: ReactDragEvent) => e.preventDefault()}
      onDrop={(e: ReactDragEvent) => e.preventDefault()}
    >
      <header className="app-header">
        <div className="brand">
          <Logo />
          <div>
            <h1 className="brand-name">KadrFit</h1>
            <p className="brand-sub">Изменение размера изображений · офлайн</p>
          </div>
        </div>
        <div className="header-right">
          <span className="privacy-pill">
            <Icon name="shield" size={15} />
            Только на этом устройстве
          </span>
          <button
            type="button"
            className="theme-btn"
            onClick={cycleTheme}
            aria-label={`${themeLabel}. Переключить тему`}
            title={`${themeLabel}. Нажмите, чтобы переключить`}
            data-testid="theme-toggle"
          >
            <Icon name={themeIcon} size={17} />
            <span>{themeShort}</span>
          </button>
        </div>
      </header>

      <main className="app-grid">
        <SettingsPanel
          settings={settings}
          disabled={processing}
          canApply={files.length > 0}
          onModeChange={(mode) => dispatch({ type: 'SET_MODE', mode })}
          onWidthChange={(value) => dispatch({ type: 'SET_WIDTH', value })}
          onHeightChange={(value) => dispatch({ type: 'SET_HEIGHT', value })}
          onPercentChange={(value) => dispatch({ type: 'SET_PERCENT', value })}
          onQualityChange={(value) => dispatch({ type: 'SET_QUALITY', value })}
          onOutputFormatChange={(value) =>
            dispatch({ type: 'SET_OUTPUT_FORMAT', value })
          }
          onLockChange={(value) => dispatch({ type: 'SET_LOCK', value })}
          onPreset={(presetId) => dispatch({ type: 'APPLY_PRESET', presetId })}
          onReset={() => dispatch({ type: 'RESET_SETTINGS' })}
          onApply={() => {
            void handleApply();
          }}
        />
        <FilesPanel
          files={files}
          settings={settings}
          processing={processing}
          progress={progress}
          lastSaveDir={lastSaveDir}
          onChooseFiles={chooseFiles}
          onProcessFolder={() => {
            void handleProcessFolder();
          }}
          onRemove={removeFile}
          onClear={clearFiles}
          onSaveOne={handleSaveOne}
          onSaveAll={handleSaveAll}
          onOpenFolder={handleOpenFolder}
        />
      </main>

      <input
        ref={fileInputRef}
        className="visually-hidden"
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        tabIndex={-1}
        aria-hidden="true"
        data-testid="file-input"
        onChange={handleInputChange}
      />

      {isDragging && !processing && (
        <div className="drop-overlay" data-testid="drop-overlay">
          <div className="drop-overlay-card">
            <span className="drop-overlay-icon"><Icon name="upload" size={30} /></span>
            <span>Отпустите, чтобы добавить изображения</span>
          </div>
        </div>
      )}

      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.kind}`} role="status" data-testid="toast">
            <span className="toast-icon">
              <Icon
                name={t.kind === 'success' ? 'check' : t.kind === 'error' ? 'alert' : 'shield'}
                size={17}
              />
            </span>
            <span className="toast-text">{t.text}</span>
            <button
              type="button"
              className="icon-btn icon-btn--small"
              aria-label="Закрыть уведомление"
              onClick={() => dismissToast(t.id)}
            >
              <Icon name="x" size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
