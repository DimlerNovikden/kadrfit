import { useEffect, useId, useState, type JSX } from 'react';
import { clamp } from '../lib/resize';

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onCommit: (value: number) => void;
  disabled?: boolean;
  testId?: string;
  hint?: string;
}

/**
 * Числовое поле с локальным текстом: коммитит значение по blur/Enter,
 * клампит в диапазон [min, max]. Стрелки вверх/вниз тоже коммитят.
 */
export function NumberField({
  label,
  value,
  min,
  max,
  suffix,
  onCommit,
  disabled,
  testId,
  hint,
}: NumberFieldProps): JSX.Element {
  const id = useId();
  const [text, setText] = useState(String(value));

  useEffect(() => {
    setText(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = Number(String(raw).replace(',', '.').trim());
    if (!Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    const next = Math.round(clamp(parsed, min, max));
    setText(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className={`input-wrap${disabled ? ' is-disabled' : ''}`}>
        <input
          id={id}
          className="input"
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={text}
          disabled={disabled}
          data-testid={testId}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit((e.target as HTMLInputElement).value);
            }
          }}
        />
        {suffix && <span className="input-suffix" aria-hidden="true">{suffix}</span>}
      </div>
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
