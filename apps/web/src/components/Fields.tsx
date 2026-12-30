import type { ChangeEvent, ReactNode } from 'react';
import { Icon } from './Icon';

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="field">
      {label ? (
        <div className="field-label">
          <label htmlFor={htmlFor}>{label}</label>
        </div>
      ) : null}
      {children}
      {hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  title?: string;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
  wrap = false,
}: {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  disabled?: boolean;
  wrap?: boolean;
}) {
  return (
    <div className={`seg ${wrap ? 'seg-wrap' : ''}`} role="group" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`seg-item ${opt.value === value ? 'is-active' : ''}`}
          aria-pressed={opt.value === value}
          disabled={disabled}
          title={opt.title}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  display,
  disabled = false,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  display?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className={`slider-row ${disabled ? 'is-disabled' : ''}`}>
      <div className="slider-head">
        <span className="slider-label">{label}</span>
        <span className="slider-value mono">{display ?? value}</span>
      </div>
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={typeof label === 'string' ? label : undefined}
        aria-valuetext={typeof display === 'string' ? display : undefined}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

export function CheckRow({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: ReactNode;
}) {
  return (
    <label className="check-row">
      <input type="checkbox" checked={checked} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.checked)} />
      <span className="check-box" aria-hidden="true">
        <Icon name="check" size={12} />
      </span>
      <span>{label}</span>
    </label>
  );
}

export function ColorField({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className={`color-field ${disabled ? 'is-disabled' : ''}`}>
      <input
        type="color"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        aria-label="color"
      />
      <span className="mono">{value.toUpperCase()}</span>
    </div>
  );
}

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'ok' }) {
  return (
    <p className={`note note-${tone}`}>
      <Icon name={tone === 'warn' ? 'alert' : tone === 'ok' ? 'check' : 'info'} size={14} />
      <span>{children}</span>
    </p>
  );
}
