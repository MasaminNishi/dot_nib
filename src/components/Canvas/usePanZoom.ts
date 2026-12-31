import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { useEditorStore } from '../../store/useEditorStore';
import type { Point } from '../../types/document';

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;

/**
 * ホイールでの拡大・縮小と、Space + ドラッグ（または中ボタンドラッグ）での移動。
 * start / move / end は、移動操作として処理したとき true を返す。
 */
export function usePanZoom(ref: RefObject<SVGSVGElement | null>, paperCenter: Point) {
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const last = useRef<Point | null>(null);
  const { x: centerX, y: centerY } = paperCenter;

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    // React の onWheel は passive のため、ブラウザ側の拡大・スクロールを止められない
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
      useEditorStore
        .getState()
        .zoomBy(Math.exp(-pixels * 0.0015), { x: p.x - centerX, y: p.y - centerY });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [ref, centerX, centerY]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== ' ' || isTextField(event.target)) return;
      if (event.type === 'keyup') setSpaceHeld(false);
      // キャンバス上では、直前に押したボタンが Space で再度押されるのを防ぐ
      else if (!ref.current?.matches(':hover')) return;
      else setSpaceHeld(true);
      if (ref.current?.matches(':hover')) event.preventDefault();
    };
    const release = () => setSpaceHeld(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', release);
    };
  }, [ref]);

  return {
    cursor: panning ? 'cursor-grabbing' : spaceHeld ? 'cursor-grab' : null,
    start: (event: PointerEvent<SVGSVGElement>): boolean => {
      if (event.button !== 1 && !(event.button === 0 && spaceHeld)) return false;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      last.current = { x: event.clientX, y: event.clientY };
      setPanning(true);
      return true;
    },
    move: (event: PointerEvent<SVGSVGElement>): boolean => {
      if (!last.current) return false;
      const scale = event.currentTarget.getScreenCTM()?.a ?? 1;
      useEditorStore.getState().panBy({
        x: (last.current.x - event.clientX) / scale,
        y: (last.current.y - event.clientY) / scale,
      });
      last.current = { x: event.clientX, y: event.clientY };
      return true;
    },
    end: (): boolean => {
      if (!last.current) return false;
      last.current = null;
      setPanning(false);
      return true;
    },
  };
}
