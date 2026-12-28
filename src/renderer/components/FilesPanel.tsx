import type { JSX } from 'react';
import { computeOutputSize, formatBytes, formatDimensions } from '../lib/resize';
import type { ResizeSettings, SourceFile } from '../lib/types';
import type { Progress } from '../state/appReducer';
import { DropZone } from './DropZone';
import { Icon } from './Icon';

interface FilesPanelProps {
  files: SourceFile[];
  settings: ResizeSettings;
  processing: boolean;
  progress: Progress | null;
  lastSaveDir: string | null;
  onChooseFiles: () => void;
  onProcessFolder: () => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onSaveOne: (id: string) => void;
  onSaveAll: () => void;
  onOpenFolder: () => void;
}

const STATUS_LABEL: Record<SourceFile['status'], string> = {
  ready: 'Ожидает',
  processing: 'Обработка…',
  done: 'Готово',
  error: 'Ошибка',
};

function baseName(p: string): string {
  return p.split(/[\\/]/).pop() || p;
}

export function FilesPanel({
  files,
  settings,
  processing,
  progress,
  lastSaveDir,
  onChooseFiles,
  onProcessFolder,
  onRemove,
  onClear,
  onSaveOne,
  onSaveAll,
  onOpenFolder,
}: FilesPanelProps): JSX.Element {
  const doneFiles = files.filter((f) => f.status === 'done' && f.result);
  const errorFiles = files.filter((f) => f.status === 'error');
  const savedFiles = doneFiles.filter((f) => f.result?.savedPath);
  const totalOriginal = files.reduce((sum, f) => sum + f.size, 0);
  const totalResult = doneFiles.reduce((sum, f) => sum + (f.result?.size || 0), 0);
  const savedCount = savedFiles.length;

  return (
    <section className="card files-card" aria-labelledby="files-title">
      <div className="card-head files-head">
        <div className="files-heading">
          <h2 id="files-title" className="card-title">Изображения</h2>
          {files.length > 0 && (
            <span className="count-pill" data-testid="file-count">{files.length}</span>
          )}
        </div>
        <div className="files-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onProcessFolder}
            disabled={processing}
            data-testid="folder-process-button"
            title="Выбрать папку с изображениями и папку для сохранения — обработка запустится сразу"
          >
            <Icon name="folder" size={15} />
            Обработать папку…
          </button>
          {files.length > 0 && (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-ghost-danger"
                onClick={onClear}
                disabled={processing}
                data-testid="clear-files"
              >
                <Icon name="trash" size={15} />
                Очистить
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onSaveAll}
                disabled={processing || doneFiles.length === 0}
                data-testid="save-all-button"
              >
                <Icon name="save" size={15} />
                Сохранить все
              </button>
            </>
          )}
        </div>
      </div>

      {files.length === 0 ? (
        <div className="empty-state">
          <DropZone disabled={processing} onChoose={onChooseFiles} />
          <ul className="empty-hints">
            <li>Пакетная обработка: можно добавить сразу несколько файлов</li>
            <li>Пиксели или проценты, пропорции и пресеты размеров</li>
            <li>Результат сохраняется в выбранную папку без перезаписи</li>
          </ul>
        </div>
      ) : (
        <>
          <DropZone compact disabled={processing} onChoose={onChooseFiles} />
          {progress && (
            <div className="progress-block">
              <div className="progress-top">
                <span>
                  {progress.current === 0
                    ? 'Подготовка…'
                    : `Обработка ${progress.current} из ${progress.total}…`}
                </span>
                <span>{Math.round((progress.current / Math.max(1, progress.total)) * 100)}%</span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-label="Обработка изображений"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.current}
              >
                <div
                  className="progress-fill"
                  style={{ width: `${(progress.current / Math.max(1, progress.total)) * 100}%` }}
                />
              </div>
            </div>
          )}
          <ul className="file-list" aria-label="Список изображений">
            {files.map((file) => {
              const forecast = computeOutputSize(file.width, file.height, settings);
              const res = file.result;
              const stale = Boolean(
                res && (res.width !== forecast.width || res.height !== forecast.height)
              );
              return (
                <li
                  key={file.id}
                  className={`file-row status-${file.status}`}
                  data-testid="file-row"
                  data-file-name={file.name}
                >
                  <div className="file-thumb">
                    <img src={file.previewUrl} alt="" draggable={false} />
                  </div>
                  <div className="file-main">
                    <div className="file-top">
                      <span className="file-name" title={file.name}>{file.name}</span>
                      <span className={`status-badge status-badge--${file.status}`} data-testid="file-status">
                        {file.status === 'processing' && <span className="spinner" aria-hidden="true" />}
                        {file.status === 'done' && <Icon name="check" size={13} />}
                        {file.status === 'error' && <Icon name="alert" size={13} />}
                        {STATUS_LABEL[file.status]}
                      </span>
                    </div>
                    <div className="file-meta">
                      <span>{formatDimensions(file.width, file.height)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(file.size)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{file.format.label}</span>
                    </div>
                    <div className="file-target">
                      {file.status === 'error' ? (
                        <span className="file-error" role="alert" data-testid="file-error">
                          {file.error || 'Не удалось обработать файл'}
                        </span>
                      ) : (
                        <>
                          <span className="forecast" data-testid="forecast">
                            → {formatDimensions(forecast.width, forecast.height)}
                          </span>
                          {res && (
                            <span
                              className={`result-line${stale ? ' is-stale' : ''}`}
                              data-testid="result-line"
                            >
                              <Icon name="check" size={13} />
                              <span>
                                {res.width}×{res.height} · {formatBytes(res.size)} · {res.fileName}
                                {res.savedPath ? ` · сохранено как ${baseName(res.savedPath)}` : ''}
                                {stale ? ' · настройки изменились, примените заново' : ''}
                              </span>
                            </span>
                          )}
                          {file.notice && <span className="file-notice">{file.notice}</span>}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="file-actions">
                    {file.status === 'done' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onSaveOne(file.id)}
                        disabled={processing}
                        data-testid="save-one"
                      >
                        <Icon name="download" size={14} />
                        Сохранить
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Удалить ${file.name}`}
                      title="Удалить"
                      onClick={() => onRemove(file.id)}
                      disabled={processing}
                      data-testid="remove-file"
                    >
                      <Icon name="x" size={17} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {savedCount > 0 && lastSaveDir && (
            <div className="save-banner" data-testid="save-banner">
              <span className="save-banner-icon"><Icon name="folder" size={18} /></span>
              <div className="save-banner-text">
                <strong>Сохранено файлов: {savedCount}</strong>
                <span title={lastSaveDir}>{lastSaveDir}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onOpenFolder}
                data-testid="open-folder"
              >
                Открыть папку
              </button>
            </div>
          )}

          <footer className="files-footer">
            <span>
              Всего: {files.length}
              {doneFiles.length > 0 ? ` · готово: ${doneFiles.length}` : ''}
              {errorFiles.length > 0 ? ` · ошибок: ${errorFiles.length}` : ''}
            </span>
            <span>
              {formatBytes(totalOriginal)}
              {totalResult > 0 ? ` → ${formatBytes(totalResult)}` : ''}
            </span>
          </footer>
        </>
      )}
    </section>
  );
}
