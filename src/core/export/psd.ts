import { writePsd, type BlendMode, type Layer, type Psd } from 'ag-psd';
import { renderStroke } from '../effects/stroke';
import type { LayerNode, PsdDocument } from '../psd/types';
import { plan, type ClipMap } from '../psd/clip';
import { compositeDocument, type StrokeMap } from './composite';

/** 새 PSD에 들어갈 픽셀 용량 추정(바이트). 큰 파일 경고용. */
export function estimatePsdBytes(doc: PsdDocument, strokes: StrokeMap, bg: string | null = null): number {
  let px = doc.width * doc.height * (bg ? 2 : 1); // 합성 이미지 (+ 배경 레이어)
  const walk = (nodes: LayerNode[]) => {
    for (const n of nodes) {
      if (n.children) { walk(n.children); continue; }
      px += n.width * n.height;
      if (strokes[n.id]?.enabled) px += (n.width + 204) * (n.height + 204);
    }
  };
  walk(doc.roots);
  return px * 4;
}

/** 외곽선을 별도 레이어("<이름> 획")로 포함한 새 PSD. 마스크/텍스트/스마트 오브젝트 등은 픽셀로 저장된다. */
export function buildPsdFile(doc: PsdDocument, visible: Record<string, boolean>, strokes: StrokeMap, clip: ClipMap = {}, bg: string | null = null): ArrayBuffer {
  // 클리핑 레이어는 PSD의 clipping 플래그로 저장한다. 클리핑 레이어의 외곽선 레이어도 같은 기준 레이어에 클리핑된다.
  const layerOf = (n: LayerNode, clipping: boolean): Layer => {
    const base = { name: n.name, hidden: !visible[n.id], opacity: n.opacity, blendMode: n.blendMode as BlendMode, ...(clipping ? { clipping: true } : {}) };
    return n.canvas ? { ...base, left: n.left, top: n.top, canvas: n.canvas } : base;
  };
  const strokeLayer = (n: LayerNode, clipping: boolean): Layer | null => {
    const st = strokes[n.id];
    if (!st?.enabled || !n.canvas) return null;
    const r = renderStroke(n.canvas, st);
    if (!r) return null;
    return {
      name: `${n.name} 획`, left: n.left + r.offsetX, top: n.top + r.offsetY, canvas: r.canvas,
      hidden: !visible[n.id], opacity: n.opacity * (st.opacity / 100), blendMode: st.blendMode as BlendMode,
      ...(clipping ? { clipping: true } : {}),
    };
  };
  const build = (nodes: LayerNode[]): Layer[] => {
    const out: Layer[] = [];
    for (const it of plan(nodes, clip)) {
      const n = it.node;
      if (n.kind === 'group') {
        out.push({ name: n.name, children: build(n.children ?? []), hidden: !visible[n.id], opacity: n.opacity, blendMode: n.blendMode as BlendMode, opened: true });
        continue;
      }
      out.push(layerOf(n, false));
      for (const c of it.clipped) {
        out.push(layerOf(c, true));
        const cs = strokeLayer(c, true); if (cs) out.push(cs);
      }
      const bs = strokeLayer(n, false); if (bs) out.push(bs); // 기준 레이어의 외곽선은 클리핑 묶음 위에 둔다
    }
    return out;
  };
  const children = build(doc.roots);
  if (bg) {
    const c = document.createElement('canvas'); c.width = doc.width; c.height = doc.height;
    const x = c.getContext('2d')!; x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
    children.unshift({ name: '배경색', left: 0, top: 0, canvas: c });
  }
  const psd: Psd = {
    width: doc.width, height: doc.height,
    canvas: compositeDocument(doc, visible, strokes, clip, bg), // 합성 이미지(다른 뷰어/썸네일용)
    children,
  };
  return writePsd(psd, { generateThumbnail: true, noBackground: true });
}
