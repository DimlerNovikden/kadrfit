import type { JSX, KeyboardEvent } from 'react';
import { Icon } from './Icon';

interface DropZoneProps {
  compact?: boolean;
  disabled?: boolean;
  onChoose: () => void;
}

/** Зона загрузки: большая (пустой список) и компактная (файлы уже есть). Клик открывает диалог. */
export function DropZone({ compact = false, disabled, onChoose }: DropZoneProps): JSX.Element {
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onChoose();
    }
  };

  return (
    <div
      className={`dropzone ${compact ? 'dropzone--compact' : ''}${disabled ? ' is-disabled' : ''}`}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      data-testid={compact ? 'dropzone-compact' : 'dropzone'}
      onClick={() => {
        if (!disabled) onChoose();
      }}
      onKeyDown={handleKeyDown}
    >
      <span className="dropzone-icon">
        <Icon name="upload" size={compact ? 20 : 26} />
      </span>
      <div className="dropzone-text">
        <span className="dropzone-title">
          {compact ? 'Добавить ещё изображения' : 'Перетащите изображения сюда'}
        </span>
        <span className="dropzone-sub">
          {compact
            ? 'или нажмите, чтобы выбрать файлы'
            : 'или нажмите, чтобы выбрать файлы · можно несколько'}
        </span>
        {!compact && (
          <span className="dropzone-formats">PNG · JPEG · WebP · BMP · GIF (анимация сохраняется)</span>
        )}
      </div>
      {compact && <span className="btn btn-secondary btn-sm dropzone-btn">Выбрать файлы</span>}
    </div>
  );
}
