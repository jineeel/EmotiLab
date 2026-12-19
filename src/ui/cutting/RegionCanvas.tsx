import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Image as KImage, Layer, Rect, Stage, Text, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { CutSource, Rect as R } from '../../core/cutting/types';
import { makeChecker } from '../checker';

interface Props {
  source: CutSource;
  regions: R[];
  selected: number;
  onSelect: (i: number) => void;
  onChange: (i: number, r: R) => void; // 확정(드래그/리사이즈 끝)
  onLive: (i: number, r: R | null) => void; // 진행 중 미리보기용
}

const rnd = Math.round;

export default function RegionCanvas({ source, regions, selected, onSelect, onChange, onLive }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<Konva.Stage>(null);
  const tr = useRef<Konva.Transformer>(null);
  const rects = useRef<Record<number, Konva.Rect | null>>({});
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ scale: 0.1, x: 0, y: 0 });
  const measured = useRef(false); // 화면 크기를 실제로 측정한 뒤에만 '맞추기'를 계산한다
  const pendingFit = useRef(true);
  const checker = useMemo(makeChecker, []);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const upd = () => { measured.current = true; setSize({ w: el.clientWidth, h: el.clientHeight }); };
    const ro = new ResizeObserver(upd);
    ro.observe(el); upd();
    return () => ro.disconnect();
  }, []);

  const fit = () => {
    const w = wrap.current?.clientWidth || size.w, h = wrap.current?.clientHeight || size.h; // 렌더 시점의 state가 아니라 실제 크기
    const s = Math.min((w - 40) / source.width, (h - 40) / source.height);
    setView({ scale: s, x: (w - source.width * s) / 2, y: (h - source.height * s) / 2 });
  };
  useEffect(() => { pendingFit.current = true; if (measured.current) { fit(); pendingFit.current = false; } }, [source]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pendingFit.current && size.w > 50 && size.h > 50) { fit(); pendingFit.current = false; } }, [size]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomAt = (f: number, cx: number, cy: number) => setView((v) => {
    const ns = Math.min(32, Math.max(0.02, v.scale * f)), k = ns / v.scale;
    return { scale: ns, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
  });

  // 선택 영역에 크기 조절 핸들 연결
  useEffect(() => {
    const n = rects.current[selected];
    tr.current?.nodes(n ? [n] : []);
    tr.current?.getLayer()?.batchDraw();
  }, [selected, regions.length]);

  const s = view.scale;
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
          <Rect width={source.width} height={source.height} fillPatternImage={checker as unknown as HTMLImageElement}
            fillPatternScale={{ x: 40, y: 40 }} listening={false} />
          <KImage image={source.image as CanvasImageSource as HTMLImageElement} width={source.width} height={source.height} listening={false} />
          {regions.map((r, i) => (
            <Rect
              key={i} ref={(n) => { rects.current[i] = n; }}
              x={r.x} y={r.y} width={r.w} height={r.h}
              stroke={i === selected ? '#ff9500' : '#ff6b9a'} strokeWidth={i === selected ? 2 : 1.2} strokeScaleEnabled={false}
              fill="rgba(255,255,255,0.01)" draggable
              onMouseDown={() => onSelect(i)} onTap={() => onSelect(i)} onDragStart={() => onSelect(i)}
              onDragMove={(e) => onLive(i, { ...r, x: rnd(e.target.x()), y: rnd(e.target.y()) })}
              onDragEnd={(e) => { onLive(i, null); onChange(i, { ...r, x: rnd(e.target.x()), y: rnd(e.target.y()) }); }}
              onTransform={(e) => {
                const n = e.target as Konva.Rect;
                onLive(i, { x: rnd(n.x()), y: rnd(n.y()), w: Math.max(1, rnd(n.width() * n.scaleX())), h: Math.max(1, rnd(n.height() * n.scaleY())) });
              }}
              onTransformEnd={(e) => {
                const n = e.target as Konva.Rect;
                const next = { x: rnd(n.x()), y: rnd(n.y()), w: Math.max(1, rnd(n.width() * n.scaleX())), h: Math.max(1, rnd(n.height() * n.scaleY())) };
                n.scaleX(1); n.scaleY(1);
                onLive(i, null); onChange(i, next);
              }}
            />
          ))}
          {regions.map((r, i) => (
            <Text key={'t' + i} x={r.x + 6 / s} y={r.y + 4 / s} text={String(i + 1)} fontSize={16 / s} fontStyle="bold"
              fill={i === selected ? '#ff9500' : '#ff6b9a'} listening={false} />
          ))}
          <Transformer ref={tr} rotateEnabled={false} flipEnabled={false} keepRatio={false} anchorSize={9}
            boundBoxFunc={(o, n) => (n.width < 6 || n.height < 6 ? o : n)} />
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
