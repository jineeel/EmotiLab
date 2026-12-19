import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Circle, Image as KImage, Layer, Rect, Stage } from 'react-konva';
import type Konva from 'konva';
import { makeChecker } from '../checker';
import { useView } from './useView';

export type Tool = 'erase' | 'restore' | 'move';
export interface EraseHandle { undo: () => void; redo: () => void }
export interface EraseState { canUndo: boolean; canRedo: boolean }

interface Props {
  orig: HTMLCanvasElement; // 되살리기 기준(자른 직후 원본)
  work: HTMLCanvasElement; // 편집 대상
  tool: Tool;
  size: number; // 붓 지름(작업 이미지 픽셀)
  hardness: number; // 0..100
  bg: string | null; // 미리보기 배경색(저장에는 영향 없음)
  onEdited: () => void; // 획이 끝나거나 실행 취소/다시 실행 후
  onState: (s: EraseState) => void;
}

interface Patch { x: number; y: number; before: ImageData; after: ImageData }
const LIMIT = 50;

/** 지우개/되살리기 붓. 획 단위로 바뀐 부분만 저장해 실행 취소(메모리 절약). */
const EraseCanvas = forwardRef<EraseHandle, Props>(function EraseCanvas({ orig, work, tool, size, hardness, bg, onEdited, onState }, ref) {
  const { wrap, size: box, view, setView, fit, zoomAt } = useView(work.width, work.height);
  const stage = useRef<Konva.Stage>(null);
  const img = useRef<Konva.Image>(null);
  const checker = useMemo(makeChecker, []);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [spaceKey, setSpaceKey] = useState(false); // Space 를 누르고 있는 동안 이동
  const undoS = useRef<Patch[]>([]), redoS = useRef<Patch[]>([]);
  const snap = useRef<HTMLCanvasElement | null>(null);
  const stroke = useRef<{ last: { x: number; y: number }; box: { x0: number; y0: number; x1: number; y1: number } } | null>(null);

  const draw = () => img.current?.getLayer()?.batchDraw();
  const report = useCallback(() => onState({ canUndo: undoS.current.length > 0, canRedo: redoS.current.length > 0 }), [onState]);
  useEffect(() => { undoS.current = []; redoS.current = []; report(); }, [work, report]);

  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'INPUT') { setSpaceKey(true); e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setSpaceKey(false); };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  // 붓 한 번 찍기
  const stamp = (x: number, y: number) => {
    const ctx = work.getContext('2d')!;
    const r = size / 2, hard = hardness >= 99;
    const sb = stroke.current!.box;
    sb.x0 = Math.min(sb.x0, x - r - 1); sb.y0 = Math.min(sb.y0, y - r - 1); sb.x1 = Math.max(sb.x1, x + r + 1); sb.y1 = Math.max(sb.y1, y + r + 1);
    if (tool === 'erase') {
      ctx.save(); ctx.globalCompositeOperation = 'destination-out';
      if (hard) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.fillStyle = gradient(ctx, x, y, r, hardness); ctx.fillRect(x - r, y - r, size, size); }
      ctx.restore();
    } else if (hard) {
      const bx = Math.max(0, Math.floor(x - r - 1)), by = Math.max(0, Math.floor(y - r - 1));
      const bw = Math.min(orig.width, Math.ceil(x + r + 1)) - bx, bh = Math.min(orig.height, Math.ceil(y + r + 1)) - by;
      if (bw > 0 && bh > 0) { ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(orig, bx, by, bw, bh, bx, by, bw, bh); ctx.restore(); }
    } else {
      const d = Math.max(1, Math.ceil(size)), t = document.createElement('canvas'); t.width = d; t.height = d;
      const tc = t.getContext('2d')!;
      tc.fillStyle = gradient(tc, d / 2, d / 2, r, hardness); tc.fillRect(0, 0, d, d);
      tc.globalCompositeOperation = 'source-in'; tc.drawImage(orig, -(x - d / 2), -(y - d / 2));
      ctx.drawImage(t, x - d / 2, y - d / 2);
    }
  };
  const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const step = Math.max(1, size * 0.2), dist = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(dist / step));
    for (let i = 1; i <= n; i++) stamp(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n);
    draw();
  };
  const pos = () => stage.current!.getRelativePointerPosition()!;

  const begin = () => {
    const p = pos();
    if (!snap.current) { snap.current = document.createElement('canvas'); }
    snap.current.width = work.width; snap.current.height = work.height;
    snap.current.getContext('2d')!.drawImage(work, 0, 0);
    stroke.current = { last: p, box: { x0: p.x, y0: p.y, x1: p.x, y1: p.y } };
    stamp(p.x, p.y); draw();
  };
  const finish = () => {
    const s = stroke.current; if (!s) return; stroke.current = null;
    const x = Math.max(0, Math.floor(s.box.x0)), y = Math.max(0, Math.floor(s.box.y0));
    const w = Math.min(work.width, Math.ceil(s.box.x1)) - x, h = Math.min(work.height, Math.ceil(s.box.y1)) - y;
    if (w <= 0 || h <= 0) return;
    const before = snap.current!.getContext('2d')!.getImageData(x, y, w, h);
    const after = work.getContext('2d')!.getImageData(x, y, w, h);
    undoS.current.push({ x, y, before, after });
    if (undoS.current.length > LIMIT) undoS.current.shift();
    redoS.current = []; report(); onEdited();
  };

  useImperativeHandle(ref, () => ({
    undo: () => {
      const p = undoS.current.pop(); if (!p) return;
      work.getContext('2d')!.putImageData(p.before, p.x, p.y); redoS.current.push(p); draw(); report(); onEdited();
    },
    redo: () => {
      const p = redoS.current.pop(); if (!p) return;
      work.getContext('2d')!.putImageData(p.after, p.x, p.y); undoS.current.push(p); draw(); report(); onEdited();
    },
  }), [work, report, onEdited]); // eslint-disable-line react-hooks/exhaustive-deps

  const moving = tool === 'move' || spaceKey || panning;
  const W = work.width, H = work.height, s = view.scale;
  return (
    <div ref={wrap} className="canvaswrap" style={{ cursor: moving ? 'grab' : 'none' }}>
      <Stage
        ref={stage} width={box.w} height={box.h} draggable={moving}
        x={view.x} y={view.y} scaleX={s} scaleY={s}
        onMouseDown={(e) => {
          if (moving) { setPanning(true); return; }
          if (e.evt.button === 0) begin();
        }}
        onMouseMove={() => { setCursor(pos()); const st = stroke.current; if (st) { const p = pos(); line(st.last, p); st.last = p; } }}
        onMouseUp={() => { setPanning(false); finish(); }}
        onMouseLeave={() => { setCursor(null); finish(); }}
        onDragEnd={(e) => { if (e.target === stage.current) setView((v) => ({ ...v, x: e.target.x(), y: e.target.y() })); }}
        onWheel={(e) => {
          e.evt.preventDefault();
          const p = stage.current!.getPointerPosition()!;
          zoomAt(e.evt.deltaY < 0 ? 1.02 : 1 / 1.02, p.x, p.y);
        }}
      >
        <Layer listening={false}>
          <Rect width={W} height={H} fillPatternImage={checker as unknown as HTMLImageElement} fillPatternScale={{ x: Math.max(1, W / 60), y: Math.max(1, W / 60) }} />
          {bg && <Rect width={W} height={H} fill={bg} />}
          <KImage ref={img} image={work} width={W} height={H} />
          {cursor && !moving && (
            <Circle x={cursor.x} y={cursor.y} radius={size / 2} stroke={tool === 'erase' ? '#ff6b6b' : '#1fa14d'} strokeWidth={1.5} strokeScaleEnabled={false} />
          )}
        </Layer>
      </Stage>
      <div className="zoombox">
        <button onClick={() => zoomAt(1.25, box.w / 2, box.h / 2)}>＋</button>
        <button onClick={() => zoomAt(0.8, box.w / 2, box.h / 2)}>－</button>
        <button onClick={fit} title="화면에 맞추기">⤢</button>
        <span>{Math.round(s * 100)}%</span>
      </div>
    </div>
  );
});

function gradient(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hardness: number) {
  const g = ctx.createRadialGradient(x, y, r * (hardness / 100), x, y, r);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  return g;
}

export default EraseCanvas;
