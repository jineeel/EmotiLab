import { resizeLanczos } from '../cutting/resample';
import { cropRegion } from '../cutting/render';
import type { CutSource, Rect } from '../cutting/types';

/** 지우개 작업용 이미지의 긴 변 상한. 출력은 최대 240px 이라 이 정도면 화질 손실이 없고 메모리가 일정하다. */
export const WORK_MAX_SIDE = 2400;

const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** 영역을 잘라낸 지우개 작업용 이미지(orig: 되살리기 기준, work: 편집 대상). */
export function makeWork(src: CutSource, r: Rect): { orig: HTMLCanvasElement; work: HTMLCanvasElement } {
  let crop = cropRegion(src, r);
  let w = r.w, h = r.h;
  const k = Math.min(1, WORK_MAX_SIDE / Math.max(w, h));
  if (k < 1) {
    const nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k));
    crop = new ImageData(resizeLanczos(crop.data, w, h, nw, nh), nw, nh); w = nw; h = nh;
  }
  const orig = canvasOf(w, h); orig.getContext('2d')!.putImageData(crop, 0, 0);
  const work = canvasOf(w, h); work.getContext('2d')!.drawImage(orig, 0, 0);
  return { orig, work };
}

/** 최종 출력: 캔버스(지우개 결과)를 목표 크기로 Lanczos 축소. */
export function resizeCanvas(c: HTMLCanvasElement, tw: number, th: number): HTMLCanvasElement {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  const out = canvasOf(tw, th);
  out.getContext('2d')!.putImageData(new ImageData(resizeLanczos(d.data, c.width, c.height, tw, th), tw, th), 0, 0);
  return out;
}

/** 지우개 없이 저장할 때: 원본에서 바로 한 번만 축소(가장 좋은 화질). */
export function renderFromSource(src: CutSource, r: Rect, tw: number, th: number): HTMLCanvasElement {
  const d = cropRegion(src, r);
  const out = canvasOf(tw, th);
  out.getContext('2d')!.putImageData(new ImageData(resizeLanczos(d.data, r.w, r.h, tw, th), tw, th), 0, 0);
  return out;
}

/** 목표 비율의 가장 큰 영역을 이미지 가운데에 둔다. */
export function initialCrop(src: { width: number; height: number }, tw: number, th: number): Rect {
  const s = Math.min(src.width / tw, src.height / th);
  const w = Math.max(1, Math.floor(tw * s)), h = Math.min(src.height, Math.max(1, Math.round((w * th) / tw)));
  return { x: Math.round((src.width - w) / 2), y: Math.round((src.height - h) / 2), w, h };
}
