import { resizeLanczos } from './resample';
import type { CutSource, OutputSettings, Rect } from './types';

export const MAX_REGION_PIXELS = 36_000_000; // 영역 1개 처리 메모리 보호
export const MAX_OUTPUT_SIDE = 4096;

export interface Layout { tw: number; th: number; ox: number; oy: number } // 출력 캔버스 안에서 영역 이미지가 놓일 위치/크기

/** 출력 크기와 영역 크기는 별도로 관리한다. 비율 유지 시 찌그러지지 않게 맞추고 남는 공간은 투명. */
export function layoutOutput(r: Rect, out: OutputSettings): Layout {
  const rw = Math.max(1, r.w), rh = Math.max(1, r.h);
  let tw = out.width, th = out.height;
  if (out.keepAspect) {
    const s = Math.min(out.width / rw, out.height / rh);
    tw = Math.min(out.width, Math.max(1, Math.round(rw * s)));
    th = Math.min(out.height, Math.max(1, Math.round(rh * s)));
  }
  const ox = out.center ? Math.round((out.width - tw) / 2) : 0;
  const oy = out.center ? Math.round((out.height - th) / 2) : 0;
  return { tw, th, ox, oy };
}

/** 원본 이미지와 영역이 실제로 겹치는 부분 (영역이 이미지 밖으로 나가도 오류 없이 처리). */
export function intersect(src: { width: number; height: number }, r: Rect) {
  const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y);
  const x1 = Math.min(src.width, r.x + r.w), y1 = Math.min(src.height, r.y + r.h);
  if (x1 <= x0 || y1 <= y0) return null;
  return { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0, dx: x0 - r.x, dy: y0 - r.y };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

/** 영역을 원본 해상도 그대로(1:1) 잘라낸다. 원본 이미지는 읽기만 한다. */
export function cropRegion(src: CutSource, r: Rect): ImageData {
  if (r.w * r.h > MAX_REGION_PIXELS) throw new Error(`영역(${r.w}×${r.h})이 너무 커서 처리할 수 없습니다.`);
  const c = canvas(r.w, r.h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const i = intersect(src, r);
  if (i) ctx.drawImage(src.image, i.sx, i.sy, i.sw, i.sh, i.dx, i.dy, i.sw, i.sh);
  return ctx.getImageData(0, 0, r.w, r.h);
}

/** 최종 출력 이미지: 크롭 → Lanczos 변환 → 투명 캔버스에 배치. */
export function renderOutput(src: CutSource, r: Rect, out: OutputSettings): HTMLCanvasElement {
  const L = layoutOutput(r, out);
  const crop = cropRegion(src, r);
  const data = resizeLanczos(crop.data, r.w, r.h, L.tw, L.th);
  const res = canvas(out.width, out.height);
  res.getContext('2d')!.putImageData(new ImageData(data, L.tw, L.th), L.ox, L.oy);
  return res;
}

/** 썸네일용 빠른 미리보기 (최종 출력과 같은 배치, 브라우저 축소 사용). */
export function drawPreview(target: HTMLCanvasElement, src: CutSource, r: Rect, out: OutputSettings, box: number) {
  const f = Math.min(box / out.width, box / out.height);
  target.width = Math.max(1, Math.round(out.width * f));
  target.height = Math.max(1, Math.round(out.height * f));
  const ctx = target.getContext('2d')!;
  ctx.clearRect(0, 0, target.width, target.height);
  const i = intersect(src, r), L = layoutOutput(r, out);
  if (!i) return;
  const kx = L.tw / r.w, ky = L.th / r.h;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src.image, i.sx, i.sy, i.sw, i.sh, (L.ox + i.dx * kx) * f, (L.oy + i.dy * ky) * f, i.sw * kx * f, i.sh * ky * f);
}

export const fileName = (prefix: string, index: number) =>
  `${prefix.trim().replace(/[\\/:*?"<>|]/g, '_') || 'emoticon'}_${String(index + 1).padStart(2, '0')}.png`;

export const toPng = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG 변환에 실패했습니다.'))), 'image/png'));
