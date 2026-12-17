import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Group, Image as KImage, Layer, Rect, Stage } from 'react-konva';
import type Konva from 'konva';
import { toCompositeOp } from '../core/psd/blend';
import { makeChecker } from './checker';
import { renderStroke } from '../core/effects/stroke';
import type { StrokeSettings } from '../core/effects/types';
import type { LayerNode, PsdDocument } from '../core/psd/types';

export interface CanvasHandle {
  zoomBy: (f: number) => void;
  fit: () => void;
  actual: () => void;
}
interface Props {
  doc: PsdDocument;
  visible: Record<string, boolean>;
  selected: LayerNode | null;
  strokes: Record<string, StrokeSettings>;
  onZoom: (z: number) => void;
  onStrokeError: (msg: string | null) => void;
}

function StrokeImage({ node, settings, visible, onError }: { node: LayerNode; settings: StrokeSettings; visible: boolean; onError: (m: string | null) => void }) {
  const result = useMemo(() => {
    try { return renderStroke(node.canvas!, settings); } catch (e) { return e instanceof Error ? e : new Error(String(e)); }
  }, [node.canvas, settings]);
  const err = result instanceof Error ? result.message : null;
  useEffect(() => { onError(err); }, [err, onError]);
  if (!result || result instanceof Error) return null;
  return (
    <KImage
      image={result.canvas} x={node.left + result.offsetX} y={node.top + result.offsetY}
      visible={visible} opacity={node.opacity * (settings.opacity / 100)}
      globalCompositeOperation={toCompositeOp(settings.blendMode) ?? 'source-over'} listening={false}
    />
  );
}

// 레이어 렌더 노드: 비트맵은 재생성하지 않고 visible/opacity/효과만 바뀐다
const Node = memo(function Node({ node, visible, strokes, onError }: { node: LayerNode; visible: Record<string, boolean>; strokes: Record<string, StrokeSettings>; onError: (m: string | null) => void }) {
  const op = toCompositeOp(node.blendMode) ?? 'source-over';
  if (node.kind === 'group') {
    return (
      <Group visible={visible[node.id]} opacity={node.opacity} listening={false}>
        {node.children!.map((c) => <Node key={c.id} node={c} visible={visible} strokes={strokes} onError={onError} />)}
      </Group>
    );
  }
  if (!node.canvas) return null;
  const st = strokes[node.id];
  return (
    <>
      <KImage
        image={node.canvas} x={node.left} y={node.top}
        visible={visible[node.id]} opacity={node.opacity}
        globalCompositeOperation={op} listening={false}
      />
      {st?.enabled && <StrokeImage node={node} settings={st} visible={visible[node.id]} onError={onError} />}
    </>
  );
});

const CanvasView = forwardRef<CanvasHandle, Props>(function CanvasView({ doc, visible, selected, strokes, onZoom, onStrokeError }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<Konva.Stage>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const checker = useMemo(makeChecker, []);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const apply = useCallback((scale: number, x: number, y: number) => {
    const s = stage.current; if (!s) return;
    s.scale({ x: scale, y: scale }); s.position({ x, y }); s.batchDraw(); onZoom(scale);
  }, [onZoom]);

  const fit = useCallback(() => {
    const s = Math.min((size.w - 40) / doc.width, (size.h - 40) / doc.height);
    apply(s, (size.w - doc.width * s) / 2, (size.h - doc.height * s) / 2);
  }, [apply, size, doc.width, doc.height]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    const s = stage.current!; const old = s.scaleX();
    const next = Math.min(32, Math.max(0.02, old * factor));
    const k = next / old;
    apply(next, cx - (cx - s.x()) * k, cy - (cy - s.y()) * k);
  }, [apply]);

  useImperativeHandle(ref, () => ({
    zoomBy: (f) => zoomAt(f, size.w / 2, size.h / 2),
    fit,
    actual: () => zoomAt(1 / stage.current!.scaleX(), size.w / 2, size.h / 2),
  }), [zoomAt, fit, size]);

  // 새 문서를 열었을 때만 화면에 맞춘다
  useEffect(() => { fit(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [doc]);

  return (
    <div ref={wrap} className="canvaswrap">
      <Stage
        ref={stage} width={size.w} height={size.h} draggable
        onWheel={(e) => {
          e.evt.preventDefault();
          const p = stage.current!.getPointerPosition()!;
          zoomAt(e.evt.deltaY < 0 ? 1.02 : 1 / 1.02, p.x, p.y);
        }}
      >
        <Layer listening={false}>
          <Rect width={doc.width} height={doc.height} fillPatternImage={checker as unknown as HTMLImageElement} fillPatternScale={{ x: 40, y: 40 }} />
          {doc.roots.map((n) => <Node key={n.id} node={n} visible={visible} strokes={strokes} onError={onStrokeError} />)}
          {selected && selected.width > 0 && (
            <Rect
              x={selected.left} y={selected.top} width={selected.width} height={selected.height}
              stroke="#4da3ff" strokeWidth={1.5} strokeScaleEnabled={false} dash={[6, 4]}
            />
          )}
        </Layer>
      </Stage>
    </div>
  );
});

export default CanvasView;
