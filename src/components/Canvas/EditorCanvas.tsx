import { useRef, useState, type MouseEvent } from 'react';
import { useShallow } from 'zustand/shallow';
import { geometryFromPoints } from '../../engine/drawing';
import { resolveJoints } from '../../engine/joints';
import { backgroundFill } from '../../engine/svgExporter';
import { applySymmetry } from '../../engine/transform';
import { snapToGrid, toSvgPoint, UNIT_SCALE } from '../../engine/units';
import { selectNib, selectSymmetryCenter, useEditorStore } from '../../store/useEditorStore';
import type { Point } from '../../types/document';
import { ControlLines } from './ControlLines';
import { GridOverlay } from './GridOverlay';
import { GuideOverlay } from './GuideOverlay';
import { SelectionOverlay } from './SelectionOverlay';
import { StrokeLayer, StrokePath } from './StrokeLayer';
import { SymmetryGuide } from './SymmetryGuide';
import { usePanZoom } from './usePanZoom';
import { useSelectionDrag } from './useSelectionDrag';

/** 端のドットも操作しやすいように設ける、用紙の外側の余白（SVG 単位） */
const MARGIN = UNIT_SCALE / 2;

/** ポインタ位置をグリッド座標に変換する */
function gridPoint(event: MouseEvent<SVGSVGElement>): Point {
  const matrix = event.currentTarget.getScreenCTM();
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix?.inverse());
  return { x: p.x / UNIT_SCALE, y: p.y / UNIT_SCALE };
}

export function EditorCanvas() {
  const doc = useEditorStore((s) => s.doc);
  const nib = useEditorStore(useShallow(selectNib));
  const color = useEditorStore((s) => s.color);
  const inkMode = useEditorStore((s) => s.inkMode);
  const view = useEditorStore((s) => s.view);
  const mode = useEditorStore((s) => s.mode);
  const symmetry = useEditorStore((s) => s.symmetry);
  const center = useEditorStore(useShallow(selectSymmetryCenter));
  const pendingPoints = useEditorStore((s) => s.pendingPoints);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const selecting = useEditorStore((s) => s.selecting && !s.pickingCenter);
  const clickPoint = useEditorStore((s) => s.clickPoint);
  const cancel = useEditorStore((s) => s.cancel);
  const [hover, setHover] = useState<Point | null>(null);
  const selection = useSelectionDrag();

  const { grid } = doc;
  const width = grid.cols * UNIT_SCALE;
  const height = grid.rows * UNIT_SCALE;
  const paper = { width, height };
  const svgRef = useRef<SVGSVGElement>(null);
  const pan = usePanZoom(svgRef, { x: width / 2, y: height / 2 });
  const viewWidth = (width + MARGIN * 2) / view.zoom;
  const viewHeight = (height + MARGIN * 2) / view.zoom;

  const updateHover = (next: Point) =>
    setHover((prev) => (prev && prev.x === next.x && prev.y === next.y ? prev : next));

  const strokes =
    selection.preview.length === 0
      ? doc.strokes
      : doc.strokes.map((s) => selection.preview.find((p) => p.id === s.id) ?? s);

  const points = hover && !selecting ? [...pendingPoints, hover] : pendingPoints;
  const ghost = pendingPoints.length > 0 ? geometryFromPoints(mode, points) : null;
  const ghosts = ghost ? applySymmetry({ geometry: ghost, nib }, symmetry, center) : [];
  // 描いている途中の線も含めて角を整え、確定後と同じ見た目にする
  const joints = resolveJoints(
    [...strokes, ...ghosts.map((copy) => ({ ...copy, inkMode }))],
    grid.unitMm,
  );
  const marquee = selection.marquee && {
    from: toSvgPoint(selection.marquee.from),
    to: toSvgPoint(selection.marquee.to),
  };

  return (
    <svg
      data-testid="canvas"
      ref={svgRef}
      viewBox={[
        width / 2 + view.x - viewWidth / 2,
        height / 2 + view.y - viewHeight / 2,
        viewWidth,
        viewHeight,
      ].join(' ')}
      className={`h-full w-full touch-none select-none ${pan.cursor ?? (selecting ? 'cursor-default' : 'cursor-crosshair')}`}
      onPointerMove={(e) => {
        if (pan.move(e)) return;
        const point = gridPoint(e);
        const snapped = snapToGrid(point, grid);
        updateHover(snapped);
        selection.move(point, snapped);
      }}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(e) => {
        if (pan.start(e)) return;
        if (e.button !== 0) return;
        const point = gridPoint(e);
        const snapped = snapToGrid(point, grid);
        updateHover(snapped);
        if (selecting) {
          e.currentTarget.setPointerCapture(e.pointerId);
          selection.start(e, point);
        } else clickPoint(snapped);
      }}
      onPointerUp={(e) => {
        if (pan.end()) return;
        const point = gridPoint(e);
        selection.move(point, snapToGrid(point, grid));
        selection.end();
      }}
      onPointerCancel={() => {
        pan.end();
        selection.abort();
      }}
      onDoubleClick={(e) => {
        if (selecting) selection.selectGroup(gridPoint(e));
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <defs>
        <clipPath id="paper-clip">
          <rect {...paper} />
        </clipPath>
        <pattern id="checker" width={40} height={40} patternUnits="userSpaceOnUse">
          <rect width={40} height={40} fill="#ffffff" />
          <path d="M0 0H20V40H40V20H0Z" fill="#e8e8e8" />
        </pattern>
      </defs>
      {/* 書き出し範囲と見た目を揃えるため、用紙の外にはみ出す部分は切り取る。
          透過インクが紙の色とも乗算されるよう、背景も同じグループに入れる */}
      <g clipPath="url(#paper-clip)">
        <rect {...paper} fill={backgroundFill(doc.background) ?? 'url(#checker)'} />
        <GridOverlay grid={grid} />
        <StrokeLayer strokes={strokes} unitMm={grid.unitMm} joints={joints} />
        {ghosts.length > 0 && (
          <g opacity={0.45}>
            {ghosts.map((copy, i) => (
              <StrokePath
                key={i}
                stroke={{ ...copy, color, inkMode }}
                unitMm={grid.unitMm}
                ends={joints[strokes.length + i]}
              />
            ))}
          </g>
        )}
        <GuideOverlay grid={grid} />
        <SymmetryGuide mode={symmetry.mode} center={center} grid={grid} />
      </g>
      <rect {...paper} fill="none" stroke="#c9c5b8" pointerEvents="none" />
      {selectedIds.length > 0 && (
        <SelectionOverlay strokes={strokes.filter((s) => selectedIds.includes(s.id))} />
      )}
      {ghost && <ControlLines geometry={ghost} />}
      {points.map(toSvgPoint).map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={12}
          fill="none"
          stroke="#e2725b"
          strokeWidth={2.5}
          pointerEvents="none"
        />
      ))}
      {marquee && (
        <rect
          x={Math.min(marquee.from.x, marquee.to.x)}
          y={Math.min(marquee.from.y, marquee.to.y)}
          width={Math.abs(marquee.to.x - marquee.from.x)}
          height={Math.abs(marquee.to.y - marquee.from.y)}
          fill="#5b8def"
          fillOpacity={0.12}
          stroke="#5b8def"
          strokeWidth={1.5}
          pointerEvents="none"
        />
      )}
    </svg>
  );
}
