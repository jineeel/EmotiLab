import { toCompositeOp } from '../psd/blend';
import type { LayerNode } from '../psd/types';
import { renderStroke } from './stroke';
import type { StrokeSettings } from './types';

const MAX_BASE_PIXELS = 64_000_000;

/**
 * 기준 레이어의 불투명한 부분 안에만 보이도록 클리핑 레이어들을 합친 이미지(기준 레이어 경계 크기).
 * 원본 비트맵은 읽기만 하고 새 캔버스를 만든다. 클리핑 레이어의 외곽선도 기준 모양 안에서만 보인다.
 * 표준 모드는 정확히(source-atop), 다른 혼합 모드는 기준 모양으로 잘라낸 뒤 합성한다(반투명 가장자리는 근사).
 */
export function renderClipGroup(
  base: LayerNode, clipped: LayerNode[], visible: Record<string, boolean>, strokes: Record<string, StrokeSettings>,
): HTMLCanvasElement | null {
  if (!base.canvas) return null;
  const w = base.width, h = base.height;
  if (w * h > MAX_BASE_PIXELS) throw new Error(`클리핑 기준 레이어(${w}×${h})가 너무 커서 처리할 수 없습니다.`);
  const buf = document.createElement('canvas'); buf.width = w; buf.height = h;
  const ctx = buf.getContext('2d')!;
  ctx.drawImage(base.canvas, 0, 0);

  const put = (src: CanvasImageSource, dx: number, dy: number, mode: string, alpha: number) => {
    const op = toCompositeOp(mode) ?? 'source-over';
    ctx.globalAlpha = alpha;
    if (op === 'source-over') {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.drawImage(src, dx, dy);
    } else {
      const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
      const t = tmp.getContext('2d')!;
      t.drawImage(src, dx, dy);
      t.globalCompositeOperation = 'destination-in';
      t.drawImage(base.canvas!, 0, 0);
      ctx.globalCompositeOperation = op;
      ctx.drawImage(tmp, 0, 0);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  };

  for (const c of clipped) {
    if (!visible[c.id] || !c.canvas) continue;
    const dx = c.left - base.left, dy = c.top - base.top;
    put(c.canvas, dx, dy, c.blendMode, c.opacity);
    const st = strokes[c.id];
    if (st?.enabled) {
      const r = renderStroke(c.canvas, st);
      if (r) put(r.canvas, dx + r.offsetX, dy + r.offsetY, st.blendMode, c.opacity * (st.opacity / 100));
    }
  }
  return buf;
}
