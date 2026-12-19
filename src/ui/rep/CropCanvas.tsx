import { useEffect, useMemo, useRef, useState } from 'react';
import { Image as KImage, Layer, Rect, Stage, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { CutSource, Rect as R } from '../../core/cutting/types';
import { makeChecker } from '../checker';
import { useView } from './useView';

interface Props {
  source: CutSource;
  ratio: number; // 높이 / 너비 (목표 비율로 고정)
  rect: R;
  onChange: (r: R) => void;
}

const rnd = Math.round;
const MIN_W = 8;

/** 목표 비율이 고정된 자르기 박스. 드래그로 이동, 모서리로 크기 조절. */
export default function CropCanvas({ source, ratio, rect, onChange }: Props) {
  const { wrap, size, view, setView, fit, zoomAt } = useView(source.width, source.height);
  const stage = useRef<Konva.Stage>(null);
  const node = useRef<Konva.Rect>(null);
  const tr = useRef<Konva.Transformer>(null);
  const [live, setLive] = useState<R | null>(null);
  const checker = useMemo(makeChecker, []);
  const r = live ?? rect;

  useEffect(() => { tr.current?.nodes(node.current ? [node.current] : []); tr.current?.getLayer()?.batchDraw(); }, [source]);

  const fixed = (n: Konva.Rect): R => {
    const w = Math.max(MIN_W, rnd(n.width() * n.scaleX()));
    return { x: rnd(n.x()), y: rnd(n.y()), w, h: Math.max(1, rnd(w * ratio)) };
  };
  const s = view.scale, W = source.width, H = source.height;
  const shade = 'rgba(0,0,0,0.55)';
  return (
    <div ref={wrap} className="canvaswrap">
      <Stage
        ref={stage} width={size.w} height={size.h} draggable
        x={view.x} y={view.y} scaleX={s} scaleY={s}
        onDragEnd={(e) => { if (e.target === stage.current) setView((v) => ({ ...v, x: e.target.x(), y: e.target.y() })); }}
        onWheel={(e) => {
          e.evt.preventDefault();
          const p = stage.current!.getPointerPosition()!;
          zoomAt(e.evt.deltaY < 0 ? 1.02 : 1 / 1.02, p.x, p.y);
        }}
      >
        <Layer>
          <Rect width={W} height={H} fillPatternImage={checker as unknown as HTMLImageElement} fillPatternScale={{ x: 40, y: 40 }} listening={false} />
          <KImage image={source.image as CanvasImageSource as HTMLImageElement} width={W} height={H} listening={false} />
          {/* 자르기 영역 밖을 어둡게 */}
          <Rect x={0} y={0} width={W} height={Math.max(0, r.y)} fill={shade} listening={false} />
          <Rect x={0} y={r.y + r.h} width={W} height={Math.max(0, H - r.y - r.h)} fill={shade} listening={false} />
          <Rect x={0} y={r.y} width={Math.max(0, r.x)} height={r.h} fill={shade} listening={false} />
          <Rect x={r.x + r.w} y={r.y} width={Math.max(0, W - r.x - r.w)} height={r.h} fill={shade} listening={false} />
          <Rect
            ref={node} x={rect.x} y={rect.y} width={rect.w} height={rect.h}
            stroke="#ff9500" strokeWidth={2} strokeScaleEnabled={false} fill="rgba(255,255,255,0.01)" draggable
            onDragMove={(e) => setLive({ ...rect, x: rnd(e.target.x()), y: rnd(e.target.y()) })}
            onDragEnd={(e) => { setLive(null); onChange({ ...rect, x: rnd(e.target.x()), y: rnd(e.target.y()) }); }}
            onTransform={(e) => setLive(fixed(e.target as Konva.Rect))}
            onTransformEnd={(e) => {
              const n = e.target as Konva.Rect; const next = fixed(n);
              n.scaleX(1); n.scaleY(1); setLive(null); onChange(next);
            }}
          />
          <Transformer
            ref={tr} rotateEnabled={false} flipEnabled={false} keepRatio anchorSize={10}
            enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
            boundBoxFunc={(o, n) => (n.width < MIN_W * s ? o : n)}
          />
        </Layer>
      </Stage>
      <div className="zoombox">
        <button onClick={() => zoomAt(1.25, size.w / 2, size.h / 2)}>＋</button>
        <button onClick={() => zoomAt(0.8, size.w / 2, size.h / 2)}>－</button>
        <button onClick={fit} title="화면에 맞추기">⤢</button>
        <span>{Math.round(s * 100)}%</span>
      </div>
    </div>
  );
}
