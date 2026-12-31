import type { SymmetryMode } from '../../engine/transform';
import { useEditorStore, type EditorTool } from '../../store/useEditorStore';

const TOOLS: { tool: EditorTool; label: string; shortcut: string; icon: string }[] = [
  { tool: 'select', label: '選択', shortcut: 'V', icon: 'M6 3L18 13H12L9 20Z' },
  { tool: 'line', label: '直線', shortcut: 'L', icon: 'M4 20L20 4' },
  { tool: 'circle', label: '円', shortcut: 'O', icon: 'M4 12A8 8 0 0 1 20 12A8 8 0 0 1 4 12Z' },
  { tool: 'arc', label: '円弧', shortcut: 'A', icon: 'M4 20A16 16 0 0 1 20 4' },
  { tool: 'quad', label: '2次曲線', shortcut: 'Q', icon: 'M3 18Q12 -6 21 18' },
  { tool: 'cubic', label: '3次曲線', shortcut: 'C', icon: 'M3 18C14 18 10 6 21 6' },
];

const SYMMETRIES: { mode: SymmetryMode; label: string; icon: string }[] = [
  { mode: 'none', label: '対称なし', icon: 'M5 5H19V19H5Z' },
  { mode: 'mirror-x', label: '左右対称', icon: 'M12 3V21M8 8L4 12L8 16M16 8L20 12L16 16' },
  { mode: 'mirror-y', label: '上下対称', icon: 'M3 12H21M8 8L12 4L16 8M8 16L12 20L16 16' },
  { mode: 'mirror-xy', label: '4分割鏡面対称', icon: 'M12 3V21M3 12H21' },
  {
    mode: 'rotate-4',
    label: '4回回転対称',
    icon: 'M12 12Q12 5 18 5M12 12Q19 12 19 18M12 12Q12 19 6 19M12 12Q5 12 5 6',
  },
  {
    mode: 'kaleidoscope-8',
    label: '8回万華鏡対称',
    icon: 'M12 3V21M3 12H21M5.5 5.5L18.5 18.5M18.5 5.5L5.5 18.5',
  },
];

const button = 'rounded-md text-stone-600 hover:bg-stone-100 aria-pressed:bg-slate-800 aria-pressed:text-white';

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ToolBar() {
  const current = useEditorStore((s): EditorTool => (s.selecting ? 'select' : s.mode.tool));
  const setTool = useEditorStore((s) => s.setTool);
  const symmetry = useEditorStore((s) => s.symmetry.mode);
  const updateSymmetry = useEditorStore((s) => s.updateSymmetry);

  return (
    <nav
      aria-label="ツール"
      className="flex w-16 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-stone-200 bg-white py-3"
    >
      {TOOLS.map(({ tool, label, shortcut, icon }) => (
        <button
          key={tool}
          type="button"
          title={`${label} (${shortcut})`}
          aria-pressed={tool === current}
          onClick={() => setTool(tool)}
          className={`flex w-13 flex-col items-center gap-0.5 py-1.5 text-[11px] ${button}`}
        >
          <Icon d={icon} />
          {label}
        </button>
      ))}
      <h2 className="mt-3 text-[11px] text-stone-600">対称</h2>
      <div className="grid grid-cols-2 gap-0.5">
        {SYMMETRIES.map(({ mode, label, icon }) => (
          <button
            key={mode}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={mode === symmetry}
            onClick={() => updateSymmetry({ mode })}
            className={`p-1 ${button}`}
          >
            <Icon d={icon} />
          </button>
        ))}
      </div>
    </nav>
  );
}
