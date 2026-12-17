import { MAX_STROKE, type StrokeSettings } from './types';

const PAD = MAX_STROKE + 2; // 바깥쪽 외곽선이 레이어 밖으로 나갈 여유
const MAX_PIXELS = 64_000_000; // 이보다 큰 레이어는 메모리 보호를 위해 처리하지 않음
const INF = 1e20;

export interface StrokeResult {
  canvas: HTMLCanvasElement;
  offsetX: number; // 레이어 left 기준 오프셋 (음수)
  offsetY: number;
}

interface Cache {
  w: number; h: number; // 패딩 포함 크기
  alpha: Uint8Array;
  dOut?: Float32Array; // 불투명 픽셀까지의 거리
  dIn?: Float32Array; // 투명 픽셀까지의 거리
}
// 레이어 비트맵 단위 캐시: 두께/위치/색을 바꿔도 거리 계산은 다시 하지 않는다.
const caches = new WeakMap<HTMLCanvasElement, Cache>();

function getCache(src: HTMLCanvasElement): Cache {
  let c = caches.get(src);
  if (c) return c;
  const w = src.width + PAD * 2, h = src.height + PAD * 2;
  if (w * h > MAX_PIXELS) throw new Error(`레이어가 너무 커서(${src.width}×${src.height}) 외곽선을 계산할 수 없습니다.`);
  const alpha = new Uint8Array(w * h);
  if (src.width && src.height) {
    const data = src.getContext('2d')!.getImageData(0, 0, src.width, src.height).data;
    for (let y = 0; y < src.height; y++) {
      let o = (y + PAD) * w + PAD;
      for (let x = 0, i = y * src.width * 4 + 3; x < src.width; x++, i += 4) alpha[o++] = data[i];
    }
  }
  c = { w, h, alpha };
  caches.set(src, c);
  return c;
}

// Felzenszwalb 1D squared EDT
function edt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s: number;
    for (;;) {
      const p = v[k];
      s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k] && k > 0) k--; else break;
    }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const p = v[k];
    d[q] = (q - p) * (q - p) + f[p];
  }
}

/** feature(mask===1)까지의 유클리드 거리. */
function distanceTo(mask: (i: number) => boolean, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = mask(i) ? 0 : INF;
  const m = Math.max(w, h);
  const f = new Float32Array(m), d = new Float32Array(m), v = new Int32Array(m), z = new Float32Array(m + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = out[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) out[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) f[x] = out[row + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[row + x] = Math.sqrt(d[x]);
  }
  return out;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const cover = (r: number, d: number) => { const c = r - d + 1; return c <= 0 ? 0 : c >= 1 ? 1 : c; };

/** 레이어 알파를 기준으로 외곽선 비트맵을 만든다. 원본 canvas는 읽기만 한다. */
export function renderStroke(src: HTMLCanvasElement, s: StrokeSettings): StrokeResult | null {
  if (!src.width || !src.height) return null;
  const c = getCache(src);
  const needOut = s.position !== 'inside';
  const needIn = s.position !== 'outside';
  const r = s.position === 'center' ? s.size / 2 : s.size;
  if (needOut && !c.dOut) c.dOut = distanceTo((i) => c.alpha[i] >= 128, c.w, c.h);
  if (needIn && !c.dIn) c.dIn = distanceTo((i) => c.alpha[i] < 128, c.w, c.h);

  const canvas = document.createElement('canvas');
  canvas.width = c.w; canvas.height = c.h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(c.w, c.h);
  const px = img.data;
  const [cr, cg, cb] = hexToRgb(s.color);
  const { alpha } = c;
  const dOut = needOut ? c.dOut : undefined; // 캐시에 남은 다른 모드의 값을 쓰지 않도록
  const dIn = needIn ? c.dIn : undefined;
  for (let i = 0, o = 0; i < alpha.length; i++, o += 4) {
    const a = alpha[i] / 255;
    let v = 0;
    if (dOut && dOut[i] < r + 1) v = cover(r, dOut[i]) * (1 - a);
    if (dIn && dIn[i] < r + 1) v = Math.max(v, cover(r, dIn[i]) * a);
    if (v > 0) { px[o] = cr; px[o + 1] = cg; px[o + 2] = cb; px[o + 3] = Math.round(v * 255); }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, offsetX: -PAD, offsetY: -PAD };
}
