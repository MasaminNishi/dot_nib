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
  onChange: (checked: boolean) => void;
}

export function Toggle({ label, checked, onChange }: ToggleProps) {
  return (
    <label className="flex items-center justify-between text-xs text-stone-600">
      {label}
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-slate-800"
      />
    </label>
  );
}

interface ActionButtonProps {
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}

export function ActionButton({ children, disabled = false, onClick }: ActionButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded border border-stone-300 px-2 py-1 text-xs text-stone-700 hover:bg-stone-100 disabled:pointer-events-none disabled:opacity-35"
    >
      {children}
    </button>
  );
}
