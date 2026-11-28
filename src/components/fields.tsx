import { useEffect, useState } from 'react';
import { Icon } from './icons';

/** Champ numérique en mm : valide à la sortie du champ ou sur Entrée, pour ne pas recalculer à chaque frappe. */
export function MmInput({
  label,
  value,
  onChange,
  min,
  max,
  step = 10,
  unit = 'mm',
  disabled,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = (raw = draft) => {
    let v = Math.round(Number(raw.replace(',', '.')));
    if (!Number.isFinite(v)) return setDraft(String(value));
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    setDraft(String(v));
    if (v !== value) onChange(v);
  };
  const bump = (d: number) => commit(String(value + d));
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="stepper">
        <button type="button" onClick={() => bump(-step)} disabled={disabled} aria-label={`Diminuer ${label}`}><Icon name="minus" size={16} /></button>
        <input
          inputMode="numeric"
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit()}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
        <span className="unit">{unit}</span>
        <button type="button" onClick={() => bump(step)} disabled={disabled} aria-label={`Augmenter ${label}`}><Icon name="plus" size={16} /></button>
      </span>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="field">
      {label && <span className="field-label">{label}</span>}
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            className={o.value === value ? 'on' : ''}
            onClick={() => onChange(o.value)}
          >
            {o.icon}
            <span>{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Count({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="field count">
      <span className="field-label">{label}</span>
      <span className="stepper small">
        <button type="button" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Moins de ${label}`}><Icon name="minus" size={16} /></button>
        <output>{value}</output>
        <button type="button" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`Plus de ${label}`}><Icon name="plus" size={16} /></button>
      </span>
    </div>
  );
}
