import { useState, type PointerEvent } from 'react';
import { useShallow } from 'zustand/shallow';
import { geometryFromPoints } from '../../engine/drawing';
import { backgroundFill } from '../../engine/svgExporter';
import { snapToGrid, toSvgPoint, UNIT_SCALE } from '../../engine/units';
import { selectNib, useEditorStore } from '../../store/useEditorStore';
import type { Point } from '../../types/document';
import { ControlLines } from './ControlLines';
import { GridOverlay } from './GridOverlay';
import { StrokeLayer, StrokePath } from './StrokeLayer';

/** 端のドットも操作しやすいように設ける、用紙の外側の余白（SVG 単位） */
const MARGIN = UNIT_SCALE / 2;

export function EditorCanvas() {
  const doc = useEditorStore((s) => s.doc);
  const nib = useEditorStore(useShallow(selectNib));
  const color = useEditorStore((s) => s.color);
  const mode = useEditorStore((s) => s.mode);
  const pendingPoints = useEditorStore((s) => s.pendingPoints);
  const clickPoint = useEditorStore((s) => s.clickPoint);
  const cancelDrawing = useEditorStore((s) => s.cancelDrawing);
  const [hover, setHover] = useState<Point | null>(null);

  const { grid } = doc;
  const width = grid.cols * UNIT_SCALE;
  const height = grid.rows * UNIT_SCALE;
  const paper = { width, height };

  const snappedPoint = (event: PointerEvent<SVGSVGElement>): Point | null => {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return snapToGrid({ x: p.x / UNIT_SCALE, y: p.y / UNIT_SCALE }, grid);
  };

  const updateHover = (next: Point | null) =>
    setHover((prev) => (prev && next && prev.x === next.x && prev.y === next.y ? prev : next));

  const points = hover ? [...pendingPoints, hover] : pendingPoints;
  const ghost = pendingPoints.length > 0 ? geometryFromPoints(mode, points) : null;

  return (
    <svg
      data-testid="canvas"
      viewBox={`${-MARGIN} ${-MARGIN} ${width + MARGIN * 2} ${height + MARGIN * 2}`}
      className="h-full w-full cursor-crosshair touch-none select-none"
      onPointerMove={(e) => updateHover(snappedPoint(e))}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const point = snappedPoint(e);
        if (!point) return;
        updateHover(point);
        clickPoint(point);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        cancelDrawing();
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
      <rect {...paper} fill={backgroundFill(doc.background) ?? 'url(#checker)'} />
      <GridOverlay grid={grid} />
      {/* 書き出し範囲と見た目を揃えるため、用紙の外にはみ出す部分は切り取る */}
      <g clipPath="url(#paper-clip)">
        <StrokeLayer strokes={doc.strokes} unitMm={grid.unitMm} />
        {ghost && (
          <g opacity={0.45}>
            <StrokePath
              stroke={{ geometry: ghost, nib, color }}
              unitMm={grid.unitMm}
            />
          </g>
        )}
      </g>
      <rect {...paper} fill="none" stroke="#c9c5b8" pointerEvents="none" />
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
    </svg>
  );
}
