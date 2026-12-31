import { useEditorStore } from '../../store/useEditorStore';

export function ToolBar() {
  const continuous = useEditorStore((s) => s.continuous);
  const setContinuous = useEditorStore((s) => s.setContinuous);
  const cancelDrawing = useEditorStore((s) => s.cancelDrawing);

  const modes = [
    { label: '直線', path: 'M4 20L20 4', value: false },
    { label: '連続', path: 'M3 19L9 7L15 17L21 5', value: true },
  ];

  return (
    <nav
      aria-label="ツール"
      className="flex w-16 flex-col items-center gap-1 border-r border-stone-200 bg-white py-3"
    >
      {modes.map(({ label, path, value }) => (
        <button
          key={label}
          type="button"
          aria-pressed={continuous === value}
          onClick={() => {
            cancelDrawing();
            setContinuous(value);
          }}
          className="flex w-12 flex-col items-center gap-0.5 rounded-md py-1.5 text-[11px] text-stone-600 hover:bg-stone-100 aria-pressed:bg-slate-800 aria-pressed:text-white"
        >
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
            <path d={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          </svg>
          {label}
        </button>
      ))}
    </nav>
  );
}
