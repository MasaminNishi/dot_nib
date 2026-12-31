import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  DEFAULT_EXPORT_OPTIONS,
  exportBounds,
  exportSvg,
  pixelSize,
  type CropShape,
  type SvgExportOptions,
} from '../../engine/svgExporter';
import { useEditorStore } from '../../store/useEditorStore';
import { downloadBlob, downloadText } from '../download';
import { svgToPng } from '../png';
import { ActionButton, Segments, Toggle } from './controls';

const AREAS: { value: SvgExportOptions['area']; label: string }[] = [
  { value: 'canvas', label: '用紙全体' },
  { value: 'content', label: '描いた範囲' },
];
const PADDINGS = [0, 0.5, 1, 2].map((value) => ({ value, label: `${value}マス` }));
const CROPS: { value: CropShape; label: string }[] = [
  { value: 'none', label: 'なし' },
  { value: 'rounded', label: '角丸' },
  { value: 'circle', label: '円形' },
];
const DECIMALS = [0, 1, 2].map((value) => ({ value, label: `${value}桁` }));
const PNG_SIZES = [256, 512, 1024].map((value) => ({ value, label: `${value}` }));
const CHECKER = 'repeating-conic-gradient(#e8e8e8 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1 text-xs text-stone-600">
      {label}
      {children}
    </div>
  );
}

export function ExportModal({ onClose }: { onClose: () => void }) {
  const doc = useEditorStore((s) => s.doc);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState(DEFAULT_EXPORT_OPTIONS);
  const [pngSize, setPngSize] = useState(512);
  const [message, setMessage] = useState('');
  const svg = exportSvg(doc, options);

  const update = (patch: Partial<SvgExportOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
    setMessage('');
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const copy = () =>
    navigator.clipboard.writeText(svg).then(
      () => setMessage('コードをコピーしました'),
      () => setMessage('コピーできませんでした。コードを選択してコピーしてください'),
    );

  const savePng = async () => {
    const { width, height } = pixelSize(exportBounds(doc, options), pngSize);
    try {
      const png = await svgToPng(exportSvg(doc, { ...options, size: pngSize }), width, height);
      downloadBlob(png, `dotnib-${pngSize}.png`);
      setMessage('');
    } catch (error) {
      console.warn(error);
      setMessage('PNGに変換できませんでした');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="export-title"
      className="m-auto w-[48rem] max-w-[95vw] rounded-lg p-5 text-stone-800 shadow-xl backdrop:bg-black/40"
    >
      <h2 id="export-title" className="mb-4 text-sm font-semibold">
        書き出す
      </h2>
      <div className="grid gap-6 sm:grid-cols-[1fr_16rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <img
            alt="書き出しプレビュー"
            src={`data:image/svg+xml,${encodeURIComponent(svg)}`}
            style={{ background: CHECKER }}
            className="aspect-square w-full rounded border border-stone-200 object-contain"
          />
          <textarea
            readOnly
            aria-label="SVGコード"
            value={svg}
            className="h-24 resize-none rounded border border-stone-200 bg-stone-50 p-2 font-mono text-[11px] text-stone-700"
          />
        </div>
        <div className="flex flex-col gap-3">
          <Field label="範囲">
            <Segments options={AREAS} value={options.area} onChange={(area) => update({ area })} />
          </Field>
          {options.area === 'content' && (
            <>
              <Field label="余白">
                <Segments
                  options={PADDINGS}
                  value={options.padding}
                  onChange={(padding) => update({ padding })}
                />
              </Field>
              <Toggle
                label="正方形にする"
                checked={options.square}
                onChange={(square) => update({ square })}
              />
            </>
          )}
          <Field label="切り抜き">
            <Segments options={CROPS} value={options.crop} onChange={(crop) => update({ crop })} />
          </Field>
          <Toggle
            label="背景を含める"
            checked={options.includeBackground}
            disabled={doc.background.type === 'transparent'}
            onChange={(includeBackground) => update({ includeBackground })}
          />
          <Toggle
            label="罫線とドットを含める"
            checked={options.includeGrid}
            disabled={!doc.grid.showDots && !doc.grid.showRuledLines}
            onChange={(includeGrid) => update({ includeGrid })}
          />
          <div className="mt-2 flex flex-col gap-3 border-t border-stone-200 pt-4">
            <h3 className="text-xs font-semibold">SVG</h3>
            <Field label="座標の小数点以下">
              <Segments
                options={DECIMALS}
                value={options.decimals}
                onChange={(decimals) => update({ decimals })}
              />
            </Field>
            <Toggle
              label="Mニブの線を塗りの形にする"
              checked={options.outline}
              onChange={(outline) => update({ outline })}
            />
            <div className="grid grid-cols-2 gap-1">
              <ActionButton onClick={copy}>コードをコピー</ActionButton>
              <ActionButton
                primary
                onClick={() => downloadText(svg, 'dotnib.svg', 'image/svg+xml')}
              >
                SVGを保存
              </ActionButton>
            </div>
          </div>
          <div className="mt-2 flex flex-col gap-3 border-t border-stone-200 pt-4">
            <h3 className="text-xs font-semibold">PNG</h3>
            <Field label="大きさ（px）">
              <Segments options={PNG_SIZES} value={pngSize} onChange={setPngSize} />
            </Field>
            <ActionButton primary onClick={() => void savePng()}>
              PNGを保存
            </ActionButton>
          </div>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-4">
        <p role="status" className="text-xs text-stone-600">
          {message}
        </p>
        <ActionButton onClick={onClose}>閉じる</ActionButton>
      </div>
    </dialog>
  );
}
