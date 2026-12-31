import type { ReactNode } from 'react';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-stone-200 p-4">
      <h2 className="text-xs font-semibold text-stone-800">{title}</h2>
      {children}
    </section>
  );
}

interface SegmentsProps<T> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** 選択肢を横に並べた切り替えボタン */
export function Segments<T>({ options, value, onChange }: SegmentsProps<T>) {
  return (
    <div className="flex gap-1 rounded-md bg-stone-100 p-1">
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="flex-1 rounded px-2 py-1 text-xs text-stone-600 hover:bg-stone-200 aria-pressed:bg-slate-800 aria-pressed:text-white"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

interface ToggleProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function Toggle({ label, checked, disabled = false, onChange }: ToggleProps) {
  return (
    <label className="flex items-center justify-between text-xs text-stone-600 has-disabled:opacity-40">
      {label}
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-slate-800"
      />
    </label>
  );
}

interface ActionButtonProps {
  primary?: boolean;
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}

const ACTION_COLORS = {
  normal: 'border-stone-300 text-stone-700 hover:bg-stone-100',
  primary: 'border-slate-800 bg-slate-800 text-white hover:bg-slate-700',
};

export function ActionButton({
  children,
  primary = false,
  disabled = false,
  onClick,
}: ActionButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded border px-2 py-1 text-xs disabled:pointer-events-none disabled:opacity-35 ${primary ? ACTION_COLORS.primary : ACTION_COLORS.normal}`}
    >
      {children}
    </button>
  );
}
