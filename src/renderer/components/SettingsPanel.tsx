import type { JSX } from 'react';
import { OUTPUT_FORMAT_OPTIONS } from '../lib/files';
import { PRESETS } from '../lib/presets';
import { LIMITS, clamp } from '../lib/resize';
import type { OutputFormatChoice, ResizeSettings } from '../lib/types';
import { Icon } from './Icon';
import { NumberField } from './NumberField';

interface SettingsPanelProps {
  settings: ResizeSettings;
  disabled: boolean;
  canApply: boolean;
  onModeChange: (mode: ResizeSettings['mode']) => void;
  onWidthChange: (value: number) => void;
  onHeightChange: (value: number) => void;
  onPercentChange: (value: number) => void;
  onQualityChange: (value: number) => void;
  onOutputFormatChange: (value: OutputFormatChoice) => void;
  onLockChange: (value: boolean) => void;
  onPreset: (presetId: string) => void;
  onReset: () => void;
  onApply: () => void;
}

export function SettingsPanel({
  settings,
  disabled,
  canApply,
  onModeChange,
  onWidthChange,
  onHeightChange,
  onPercentChange,
  onQualityChange,
  onOutputFormatChange,
  onLockChange,
  onPreset,
  onReset,
  onApply,
}: SettingsPanelProps): JSX.Element {
  const sliderPercent = clamp(settings.percent, 1, LIMITS.sliderMaxPercent);
  return (
    <section className="card settings-card" aria-labelledby="settings-title">
      <div className="card-head">
        <h2 id="settings-title" className="card-title">Параметры</h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onReset}
          disabled={disabled}
          data-testid="reset-settings"
        >
          <Icon name="reset" size={15} />
          Сбросить
        </button>
      </div>

      <fieldset className="group" disabled={disabled}>
        <legend className="group-label">Метод изменения размера</legend>
        <div className="segmented" role="presentation">
          <label className={`segment${settings.mode === 'pixels' ? ' is-active' : ''}`}>
            <input
              type="radio"
              name="resize-mode"
              value="pixels"
              checked={settings.mode === 'pixels'}
              onChange={() => onModeChange('pixels')}
              data-testid="mode-pixels"
            />
            <span>Пиксели</span>
          </label>
          <label className={`segment${settings.mode === 'percent' ? ' is-active' : ''}`}>
            <input
              type="radio"
              name="resize-mode"
              value="percent"
              checked={settings.mode === 'percent'}
              onChange={() => onModeChange('percent')}
              data-testid="mode-percent"
            />
            <span>Проценты</span>
          </label>
        </div>
      </fieldset>

      {settings.mode === 'pixels' ? (
        <div className="group" data-testid="pixels-panel">
          <div className="field-row">
            <NumberField
              label="Ширина"
              value={settings.width}
              min={LIMITS.minDimension}
              max={LIMITS.maxDimension}
              suffix="px"
              onCommit={onWidthChange}
              disabled={disabled}
              testId="width-input"
            />
            <NumberField
              label="Высота"
              value={settings.height}
              min={LIMITS.minDimension}
              max={LIMITS.maxDimension}
              suffix="px"
              onCommit={onHeightChange}
              disabled={disabled}
              testId="height-input"
            />
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.lockAspect}
            className={`switch-row${settings.lockAspect ? ' is-on' : ''}`}
            onClick={() => onLockChange(!settings.lockAspect)}
            disabled={disabled}
            data-testid="aspect-lock"
          >
            <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
            <span className="switch-text">
              <Icon name={settings.lockAspect ? 'link' : 'unlink'} size={16} />
              Сохранять пропорции
            </span>
          </button>
          <p className="helper">
            {settings.lockAspect
              ? 'Вторая сторона пересчитывается по пропорциям каждого изображения.'
              : 'Ширина и высота задаются независимо — изображение может исказиться.'}
          </p>
        </div>
      ) : (
        <div className="group" data-testid="percent-panel">
          <div className="field-row field-row--percent">
            <div className="field field-grow">
              <label className="field-label" htmlFor="percent-slider">Проценты</label>
              <input
                id="percent-slider"
                className="range"
                type="range"
                min={1}
                max={LIMITS.sliderMaxPercent}
                step={1}
                value={sliderPercent}
                disabled={disabled}
                onChange={(e) => onPercentChange(Number(e.target.value))}
                aria-valuenow={settings.percent}
                aria-valuemin={LIMITS.minPercent}
                aria-valuemax={LIMITS.maxPercent}
              />
              <div className="range-scale" aria-hidden="true">
                <span>1%</span><span>150%</span><span>300%</span>
              </div>
            </div>
            <NumberField
              label="Значение"
              value={settings.percent}
              min={LIMITS.minPercent}
              max={LIMITS.maxPercent}
              suffix="%"
              onCommit={onPercentChange}
              disabled={disabled}
              testId="percent-input"
            />
          </div>
          <p className="helper">Размер каждого файла умножается на выбранный процент.</p>
        </div>
      )}

      <div className="group">
        <h3 className="group-label">Пресеты размеров</h3>
        <div className="presets-grid">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`preset-btn${settings.presetId === p.id ? ' is-active' : ''}`}
              onClick={() => onPreset(p.id)}
              disabled={disabled}
              data-testid={`preset-${p.id}`}
              title={p.height !== undefined
                ? `${p.label} ${p.detail}: фиксированный размер, пропорции выключаются`
                : `${p.label} ${p.detail}: по ширине, пропорции сохраняются`}
            >
              <span className="preset-label">{p.label}</span>
              <span className="preset-detail">{p.detail}</span>
            </button>
          ))}
        </div>
        <p className="helper">
          Пресеты с двумя сторонами (400×400, 1200×630) выключают сохранение пропорций.
        </p>
      </div>

      <div className="group">
        <label className="field-label" htmlFor="output-format">Формат результата</label>
        <select
          id="output-format"
          className="select"
          value={settings.outputFormat}
          disabled={disabled}
          onChange={(e) => onOutputFormatChange(e.target.value as OutputFormatChoice)}
          data-testid="output-format"
        >
          {OUTPUT_FORMAT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <p className="helper">
          «Как в исходном» сохраняет формат и анимацию GIF. При конвертации GIF берётся первый кадр.
        </p>
      </div>

      <div className="group">
        <div className="field-row field-row--percent">
          <div className="field field-grow">
            <label className="field-label" htmlFor="quality-slider">Качество JPEG и WebP</label>
            <input
              id="quality-slider"
              className="range"
              type="range"
              min={LIMITS.minQuality}
              max={LIMITS.maxQuality}
              step={1}
              value={settings.quality}
              disabled={disabled}
              onChange={(e) => onQualityChange(Number(e.target.value))}
            />
            <div className="range-scale" aria-hidden="true">
              <span>10%</span><span>55%</span><span>100%</span>
            </div>
          </div>
          <NumberField
            label="Значение"
            value={settings.quality}
            min={LIMITS.minQuality}
            max={LIMITS.maxQuality}
            suffix="%"
            onCommit={onQualityChange}
            disabled={disabled}
            testId="quality-input"
          />
        </div>
        <p className="helper">PNG и BMP сохраняются без потерь, для них параметр не действует.</p>
      </div>

      <div className="apply-block">
        <button
          type="button"
          className="btn btn-primary btn-lg btn-block"
          onClick={onApply}
          disabled={disabled || !canApply}
          data-testid="apply-button"
        >
          <Icon name="arrow-right" size={19} />
          {disabled ? 'Обработка…' : 'Применить размер'}
        </button>
        {!canApply && !disabled && (
          <p className="helper helper-center">Добавьте хотя бы одно изображение.</p>
        )}
      </div>

      <div className="local-note">
        <Icon name="shield" size={18} />
        <span>Файлы обрабатываются на этом устройстве и никуда не отправляются.</span>
      </div>
    </section>
  );
}
