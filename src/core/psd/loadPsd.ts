import { getLayerImageData, readPsd, type Layer } from 'ag-psd';
import { toCompositeOp } from './blend';
import type { LayerNode, PsdDocument } from './types';

const THUMB = 48;

function makeThumb(src: HTMLCanvasElement): string | undefined {
  if (!src.width || !src.height) return undefined;
  const s = Math.min(THUMB / src.width, THUMB / src.height, 1);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * s));
  c.height = Math.max(1, Math.round(src.height * s));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL();
}

const MAX_LAYER_SIDE = 12000; // 선언된 크기만 믿고 디코딩하지 않도록 사전 검사
const yieldUi = () => new Promise<void>((r) => setTimeout(r, 0));

/** 레이어 비트맵 1개를 디코딩하고 투명 여백을 잘라낸 canvas로 돌려준다. (원본 전체 크기 비트맵은 바로 버려짐) */
function decodeTrimmed(layer: Layer, left: number, top: number) {
  const w = (layer.right ?? 0) - left, h = (layer.bottom ?? 0) - top;
  if (w <= 0 || h <= 0) return null;
  if (w > MAX_LAYER_SIDE || h > MAX_LAYER_SIDE) throw new Error(`레이어 '${layer.name}' 크기(${w}×${h})가 너무 큽니다.`);
  const px = getLayerImageData(layer);
  if (!px) return null;
  const d = px.data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4 + 3;
    for (let x = 0; x < w; x++) {
      if (d[row + x * 4] !== 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < 0) return null; // 완전히 투명
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const out = new ImageData(cw, ch);
  for (let y = 0; y < ch; y++) {
    const s0 = ((y + y0) * w + x0) * 4;
    out.data.set(d.subarray(s0, s0 + cw * 4), y * cw * 4);
  }
  canvas.getContext('2d')!.putImageData(out, 0, 0);
  return { canvas, left: left + x0, top: top + y0, width: cw, height: ch };
}

async function convert(layer: Layer, path: string, docWarn: Set<string>): Promise<LayerNode> {
  const left = layer.left ?? 0;
  const top = layer.top ?? 0;
  const right = layer.right ?? left;
  const bottom = layer.bottom ?? top;
  const warnings: string[] = [];
  const mode = layer.blendMode ?? 'normal';
  if (!toCompositeOp(mode)) warnings.push(`혼합 모드 '${mode}' 미지원 (일반으로 표시)`);
  if (layer.mask) warnings.push('레이어 마스크 미적용');
  if (layer.vectorMask) warnings.push('벡터 마스크 미적용');
  if (layer.clipping) warnings.push('클리핑 마스크 미적용');
  if (layer.effects) warnings.push('기존 레이어 스타일 미적용');
  if (layer.adjustment) warnings.push('조정 레이어 미적용');
  if (layer.text) warnings.push('텍스트 레이어: 저장된 픽셀로만 표시');
  if (layer.placedLayer) warnings.push('스마트 오브젝트: 저장된 픽셀로만 표시');
  if (layer.vectorFill || layer.vectorStroke) warnings.push('셰이프 레이어: 저장된 픽셀로만 표시');

  const node: LayerNode = {
    id: path,
    name: layer.name ?? '(이름 없음)',
    kind: layer.children ? 'group' : 'layer',
    hidden: !!layer.hidden,
    opacity: layer.opacity ?? 1,
    blendMode: mode,
    left, top, width: right - left, height: bottom - top,
    warnings,
  };
  if (layer.children) {
    node.children = [];
    for (let i = 0; i < layer.children.length; i++) node.children.push(await convert(layer.children[i], `${path}.${i}`, docWarn));
  } else {
    const t = decodeTrimmed(layer, left, top);
    if (t) {
      node.canvas = t.canvas; node.thumb = makeThumb(t.canvas);
      node.left = t.left; node.top = t.top; node.width = t.width; node.height = t.height;
    } else {
      node.width = 0; node.height = 0;
    }
    await yieldUi();
  }
  for (const w of warnings) docWarn.add(w.split(':')[0].split(' (')[0]);
  return node;
}

export async function loadPsd(file: File): Promise<PsdDocument> {
  const buf = await file.arrayBuffer();
  // 구조만 읽고(useRawData), 레이어 비트맵은 아래에서 하나씩 디코딩한다 → 최대 메모리 = 레이어 1개 분량
  const psd = readPsd(buf, { useRawData: true, useRawThumbnail: true, skipCompositeImageData: true, skipThumbnail: true });
  if (psd.width > 30000 || psd.height > 30000) throw new Error(`캔버스 크기(${psd.width}×${psd.height})가 너무 큽니다.`);
  const docWarn = new Set<string>();
  const warnings: string[] = [];
  if (psd.bitsPerChannel && psd.bitsPerChannel !== 8) warnings.push(`${psd.bitsPerChannel}bit PSD: 색이 정확하지 않을 수 있습니다.`);
  if (psd.colorMode !== undefined && psd.colorMode !== 3) warnings.push('RGB가 아닌 색상 모드입니다. 색이 정확하지 않을 수 있습니다.');
  const roots: LayerNode[] = [];
  for (const [i, l] of (psd.children ?? []).entries()) roots.push(await convert(l, String(i), docWarn));
  if (docWarn.size) warnings.push(`일부 레이어에 미지원 기능이 있습니다: ${[...docWarn].join(', ')}`);
  if (!roots.length) warnings.push('레이어가 없는 PSD입니다.');
  return { fileName: file.name, width: psd.width, height: psd.height, roots, warnings };
}

export function walk(nodes: LayerNode[], fn: (n: LayerNode, parent?: LayerNode) => void, parent?: LayerNode) {
  for (const n of nodes) { fn(n, parent); if (n.children) walk(n.children, fn, n); }
}
