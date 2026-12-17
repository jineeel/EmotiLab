import { toCompositeOp } from '../psd/blend';
import type { LayerNode, PsdDocument } from '../psd/types';
import { renderStroke } from '../effects/stroke';
import { renderClipGroup } from '../effects/clip';
import { plan, type ClipMap } from '../psd/clip';
import type { StrokeSettings } from '../effects/types';

export type StrokeMap = Record<string, StrokeSettings>;

/** 화면에 보이는 그대로(표시 레이어 + 외곽선)를 캔버스 전체 크기로 합성한다. 원본 비트맵은 읽기만 한다. */
export function compositeDocument(doc: PsdDocument, visible: Record<string, boolean>, strokes: StrokeMap, clip: ClipMap = {}, bg: string | null = null): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = doc.width; c.height = doc.height;
  const ctx = c.getContext('2d')!;
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
  const draw = (nodes: LayerNode[], alpha: number) => {
    for (const it of plan(nodes, clip)) {
      const n = it.node;
      if (!visible[n.id]) continue;
      const a = alpha * n.opacity;
      if (n.kind === 'group') { draw(n.children ?? [], a); continue; }
      if (!n.canvas) continue;
      ctx.globalAlpha = a;
      ctx.globalCompositeOperation = toCompositeOp(n.blendMode) ?? 'source-over';
      const src = it.clipped.length ? renderClipGroup(n, it.clipped, visible, strokes) ?? n.canvas : n.canvas;
      ctx.drawImage(src, n.left, n.top);
      const st = strokes[n.id];
      if (st?.enabled) {
        const r = renderStroke(n.canvas, st); // 실패하면 예외 → 저장을 중단하고 사용자에게 알린다(조용히 빼지 않음)
        if (r) {
          ctx.globalAlpha = a * (st.opacity / 100);
          ctx.globalCompositeOperation = toCompositeOp(st.blendMode) ?? 'source-over';
          ctx.drawImage(r.canvas, n.left + r.offsetX, n.top + r.offsetY);
        }
      }
    }
  };
  draw(doc.roots, 1);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return c;
}
