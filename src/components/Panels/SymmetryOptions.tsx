import { useEditorStore } from '../../store/useEditorStore';
import { ActionButton, Section, Toggle } from './controls';

export function SymmetryOptions() {
  const symmetry = useEditorStore((s) => s.symmetry);
  const pickingCenter = useEditorStore((s) => s.pickingCenter);
  const hasSelection = useEditorStore((s) => s.selectedIds.length > 0);
  const updateSymmetry = useEditorStore((s) => s.updateSymmetry);
  const setPickingCenter = useEditorStore((s) => s.setPickingCenter);
  if (symmetry.mode === 'none' && !hasSelection) return null;

  return (
    <Section title="対称と回転・反転">
      <Toggle
        label="ニブ角も一緒に変える"
        checked={symmetry.transformNibAngle}
        onChange={(transformNibAngle) => updateSymmetry({ transformNibAngle })}
      />
      {symmetry.mode !== 'none' && (
        <div className="grid grid-cols-2 gap-1">
          <ActionButton onClick={() => setPickingCenter(!pickingCenter)}>
            {pickingCenter ? 'ドットをクリック' : '中心を指定'}
          </ActionButton>
          <ActionButton
            disabled={symmetry.center === null}
            onClick={() => updateSymmetry({ center: null })}
          >
            中央に戻す
          </ActionButton>
        </div>
      )}
    </Section>
  );
}
