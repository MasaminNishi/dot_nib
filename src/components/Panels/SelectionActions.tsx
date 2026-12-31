import { FLIP_X, FLIP_Y, ROTATE_90 } from '../../engine/transform';
import { useEditorStore } from '../../store/useEditorStore';
import { ActionButton, Section } from './controls';

export function SelectionActions() {
  const count = useEditorStore((s) => s.selectedIds.length);
  const transform = useEditorStore((s) => s.transformSelected);
  const duplicate = useEditorStore((s) => s.duplicateSelected);
  const remove = useEditorStore((s) => s.deleteSelected);

  if (count === 0) {
    return (
      <Section title="選択">
        <p className="text-xs leading-relaxed text-stone-600">
          クリックか範囲ドラッグで選択、Shiftで追加。対称描画した線はダブルクリックでまとめて選択
        </p>
      </Section>
    );
  }
  return (
    <Section title={`${count}本を選択中`}>
      <div className="grid grid-cols-2 gap-1">
        <ActionButton onClick={() => transform(FLIP_X)}>左右反転</ActionButton>
        <ActionButton onClick={() => transform(FLIP_Y)}>上下反転</ActionButton>
        <ActionButton onClick={() => transform(ROTATE_90)}>90°回転</ActionButton>
        <ActionButton onClick={duplicate}>複製</ActionButton>
        <ActionButton onClick={remove}>削除</ActionButton>
      </div>
    </Section>
  );
}
