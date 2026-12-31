import type { ArcMode, DrawMode } from '../../engine/drawing';
import { useEditorStore } from '../../store/useEditorStore';
import { Section, Segments } from './controls';

const LINE_MODES = [
  { value: false, label: '1本ずつ' },
  { value: true, label: '連続' },
];
const ARC_MODES: { value: ArcMode; label: string }[] = [
  { value: 'quarter', label: '四分円' },
  { value: 'semi', label: '半円' },
  { value: 'three-point', label: '3点' },
];

function hint({ tool, arcMode }: DrawMode, continuous: boolean): string {
  switch (tool) {
    case 'line':
      return continuous ? '点を順にクリック。Escか右クリックで終了' : '始点 → 終点';
    case 'circle':
      return '中心 → 円周上の点';
    case 'arc':
      return arcMode === 'three-point' ? '始点 → 終点 → 通過点' : '始点 → 終点。Spaceで膨らみを反転';
    case 'quad':
      return '始点 → 終点 → 制御点';
    case 'cubic':
      return '始点 → 終点 → 制御点1 → 制御点2';
  }
}

export function ToolOptions() {
  const mode = useEditorStore((s) => s.mode);
  const continuous = useEditorStore((s) => s.continuous);
  const setContinuous = useEditorStore((s) => s.setContinuous);
  const setArcMode = useEditorStore((s) => s.setArcMode);

  return (
    <Section title="描き方">
      {mode.tool === 'line' && (
        <Segments options={LINE_MODES} value={continuous} onChange={setContinuous} />
      )}
      {mode.tool === 'arc' && (
        <Segments options={ARC_MODES} value={mode.arcMode} onChange={setArcMode} />
      )}
      <p className="text-xs text-stone-600">{hint(mode, continuous)}</p>
    </Section>
  );
}
