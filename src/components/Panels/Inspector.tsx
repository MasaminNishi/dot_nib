import { useShallow } from 'zustand/shallow';
import { selectNib, selectSelected, useEditorStore } from '../../store/useEditorStore';
import type { BackgroundConfig, NibType } from '../../types/document';
import { NibPreview } from './NibPreview';
import { ToolOptions } from './ToolOptions';
import { SelectionActions } from './SelectionActions';
import { SymmetryOptions } from './SymmetryOptions';
import { Section, Segments, Toggle } from './controls';

const ANGLE_PRESETS = [0, 30, 45, 90].map((value) => ({ value, label: `${value}°` }));
const GRID_SIZES = [8, 12, 16, 24, 32];
const NIBS: { value: NibType; label: string }[] = [
  { value: 'M', label: 'Mニブ' },
  { value: 'CM', label: 'CMニブ' },
];

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (value: number) => void;
}

function Slider({ label, value, unit, onChange, ...range }: SliderProps) {
  return (
    <label className="flex flex-col gap-1 text-xs text-stone-600">
      <span className="flex justify-between">
        {label}
        <span className="tabular-nums text-stone-800">
          {value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        value={value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        className="accent-slate-800"
        {...range}
      />
    </label>
  );
}

export function Inspector() {
  const s = useEditorStore();
  // 選択中はその線の設定を、なければこれから描く線の設定を表示する
  const [selected] = useEditorStore(useShallow(selectSelected));
  const drawingNib = useEditorStore(useShallow(selectNib));
  const nib = selected?.nib ?? drawingNib;
  const color = selected?.color ?? s.color;
  const { grid, background } = s.doc;

  return (
    <aside aria-label="設定" className="w-64 shrink-0 overflow-y-auto border-l border-stone-200 bg-white">
      {s.selecting ? <SelectionActions /> : <ToolOptions />}
      <SymmetryOptions />
      <Section title="ニブ">
        <Segments options={NIBS} value={nib.type} onChange={s.setNibType} />
        <NibPreview nib={nib} color={color} unitMm={grid.unitMm} />
        {nib.type === 'M' ? (
          <Slider
            label="線幅" unit="mm" min={0.1} max={3} step={0.05}
            value={nib.widthMm} onChange={(widthMm) => s.updateMNib({ widthMm })}
          />
        ) : (
          <>
            <Slider
              label="幅" unit="mm" min={0.2} max={5} step={0.1}
              value={nib.widthMm} onChange={(widthMm) => s.updateCMNib({ widthMm })}
            />
            <Slider
              label="厚み" unit="mm" min={0.02} max={1} step={0.02}
              value={nib.thicknessMm} onChange={(thicknessMm) => s.updateCMNib({ thicknessMm })}
            />
            <Slider
              label="角度" unit="°" min={0} max={180} step={1}
              value={nib.angleDeg} onChange={(angleDeg) => s.updateCMNib({ angleDeg })}
            />
            <Segments
              options={ANGLE_PRESETS}
              value={nib.angleDeg}
              onChange={(angleDeg) => s.updateCMNib({ angleDeg })}
            />
          </>
        )}
      </Section>

      <Section title="インク">
        <label className="flex items-center justify-between text-xs text-stone-600">
          色
          <input
            type="color"
            value={color}
            onChange={(e) => s.setColor(e.target.value)}
            className="h-7 w-12 cursor-pointer"
          />
        </label>
      </Section>

      <Section title="グリッドと背景">
        <label className="flex items-center justify-between text-xs text-stone-600">
          マス目
          <select
            value={grid.cols}
            onChange={(e) => {
              const size = Number(e.target.value);
              s.cancel();
              s.updateGrid({ cols: size, rows: size });
            }}
            className="rounded border border-stone-300 px-1 py-0.5"
          >
            {GRID_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} × {size}
              </option>
            ))}
          </select>
        </label>
        <Toggle
          label="半マスにもスナップ"
          checked={grid.subdivisions === 2}
          onChange={(on) => s.updateGrid({ subdivisions: on ? 2 : 1 })}
        />
        <Toggle
          label="ドットを表示"
          checked={grid.showDots}
          onChange={(showDots) => s.updateGrid({ showDots })}
        />
        <Toggle
          label="罫線を表示"
          checked={grid.showRuledLines}
          onChange={(showRuledLines) => s.updateGrid({ showRuledLines })}
        />
        <label className="flex items-center justify-between text-xs text-stone-600">
          背景
          <span className="flex items-center gap-1">
            {background.type === 'solid' && (
              <input
                type="color"
                aria-label="背景色"
                value={background.color}
                onChange={(e) => s.setBackground({ color: e.target.value })}
                className="h-6 w-8 cursor-pointer"
              />
            )}
            <select
              value={background.type}
              onChange={(e) =>
                s.setBackground({ type: e.target.value as BackgroundConfig['type'] })
              }
              className="rounded border border-stone-300 px-1 py-0.5"
            >
              <option value="paper">紙色</option>
              <option value="transparent">透明</option>
              <option value="solid">単色</option>
            </select>
          </span>
        </label>
      </Section>
    </aside>
  );
}
