import { writePsd, type BlendMode, type Layer, type Psd } from 'ag-psd';
import { renderStroke } from '../effects/stroke';
import type { LayerNode, PsdDocument } from '../psd/types';
import { compositeDocument, type StrokeMap } from './composite';

/** 새 PSD에 들어갈 픽셀 용량 추정(바이트). 큰 파일 경고용. */
export function estimatePsdBytes(doc: PsdDocument, strokes: StrokeMap): number {
  let px = doc.width * doc.height; // 합성 이미지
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
export function buildPsdFile(doc: PsdDocument, visible: Record<string, boolean>, strokes: StrokeMap): ArrayBuffer {
  const build = (nodes: LayerNode[]): Layer[] => {
    const out: Layer[] = [];
    for (const n of nodes) {
      const hidden = !visible[n.id];
      const blendMode = n.blendMode as BlendMode;
      if (n.kind === 'group') {
        out.push({ name: n.name, children: build(n.children ?? []), hidden, opacity: n.opacity, blendMode, opened: true });
        continue;
      }
      if (!n.canvas) { out.push({ name: n.name, hidden, opacity: n.opacity, blendMode }); continue; }
      out.push({ name: n.name, left: n.left, top: n.top, canvas: n.canvas, hidden, opacity: n.opacity, blendMode });
      const st = strokes[n.id];
      if (st?.enabled) {
        const r = renderStroke(n.canvas, st);
        if (r) {
          out.push({
            name: `${n.name} 획`, left: n.left + r.offsetX, top: n.top + r.offsetY, canvas: r.canvas,
            hidden, opacity: n.opacity * (st.opacity / 100), blendMode: st.blendMode as BlendMode,
          });
        }
      }
    }
    return out;
  };
  const psd: Psd = {
    width: doc.width, height: doc.height,
    canvas: compositeDocument(doc, visible, strokes), // 합성 이미지(다른 뷰어/썸네일용)
    children: build(doc.roots),
  };
  return writePsd(psd, { generateThumbnail: true, noBackground: true });
}
