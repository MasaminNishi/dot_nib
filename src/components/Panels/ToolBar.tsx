import type { DrawTool } from '../../engine/drawing';
import { useEditorStore } from '../../store/useEditorStore';

const TOOLS: { tool: DrawTool; label: string; shortcut: string; icon: string }[] = [
  { tool: 'line', label: '直線', shortcut: 'L', icon: 'M4 20L20 4' },
  { tool: 'arc', label: '円弧', shortcut: 'A', icon: 'M4 20A16 16 0 0 1 20 4' },
  { tool: 'quad', label: '2次曲線', shortcut: 'Q', icon: 'M3 18Q12 -6 21 18' },
  { tool: 'cubic', label: '3次曲線', shortcut: 'C', icon: 'M3 18C14 18 10 6 21 6' },
];

export function ToolBar() {
  const current = useEditorStore((s) => s.mode.tool);
  const setTool = useEditorStore((s) => s.setTool);

  return (
    <nav
      aria-label="ツール"
      className="flex w-16 flex-col items-center gap-1 border-r border-stone-200 bg-white py-3"
    >
      {TOOLS.map(({ tool, label, shortcut, icon }) => (
        <button
          key={tool}
          type="button"
          title={`${label} (${shortcut})`}
          aria-pressed={tool === current}
          onClick={() => setTool(tool)}
          className="flex w-13 flex-col items-center gap-0.5 rounded-md py-1.5 text-[11px] text-stone-600 hover:bg-stone-100 aria-pressed:bg-slate-800 aria-pressed:text-white"
        >
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
            <path d={icon} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          </svg>
          {label}
        </button>
      ))}
    </nav>
  );
}
