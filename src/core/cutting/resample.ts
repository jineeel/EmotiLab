// 고품질 축소/확대(Lanczos3). 알파를 곱한 값(premultiplied)으로 계산해
// 투명 가장자리에 색 번짐(검은/흰 테두리)이 생기지 않게 한다. DOM에 의존하지 않는다.
const A = 3;

function lanczos(x: number): number {
  if (x === 0) return 1;
  if (x <= -A || x >= A) return 0;
  const px = Math.PI * x;
  return (A * Math.sin(px) * Math.sin(px / A)) / (px * px);
}

interface Weights { start: Int32Array; count: Int32Array; w: Float32Array; stride: number }

function makeWeights(srcLen: number, dstLen: number): Weights {
  const scale = srcLen / dstLen;
  const fs = Math.max(1, scale); // 축소 시 필터를 넓혀 앨리어싱을 막는다
  const support = A * fs;
  const stride = Math.ceil(support * 2) + 2;
  const start = new Int32Array(dstLen), count = new Int32Array(dstLen), w = new Float32Array(dstLen * stride);
  for (let i = 0; i < dstLen; i++) {
    const center = (i + 0.5) * scale;
    const lo = Math.max(0, Math.floor(center - support)), hi = Math.min(srcLen - 1, Math.ceil(center + support));
    let sum = 0, n = 0;
    for (let j = lo; j <= hi; j++) { const v = lanczos((j + 0.5 - center) / fs); w[i * stride + n++] = v; sum += v; }
    for (let k = 0; k < n; k++) w[i * stride + k] /= sum;
    start[i] = lo; count[i] = n;
  }
  return { start, count, w, stride };
}

/** RGBA(straight alpha) 데이터를 dw×dh로 변환한다. */
export function resizeLanczos(src: Uint8ClampedArray, sw: number, sh: number, dw: number, dh: number): Uint8ClampedArray<ArrayBuffer> {
  if (sw === dw && sh === dh) return new Uint8ClampedArray(src) as Uint8ClampedArray<ArrayBuffer>;
  // premultiply
  const pm = new Float32Array(sw * sh * 4);
  for (let i = 0; i < sw * sh * 4; i += 4) {
    const a = src[i + 3] / 255;
    pm[i] = src[i] * a; pm[i + 1] = src[i + 1] * a; pm[i + 2] = src[i + 2] * a; pm[i + 3] = src[i + 3];
  }
  // 가로 → (dw × sh)
  const wx = makeWeights(sw, dw);
  const tmp = new Float32Array(dw * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      const s = wx.start[x], n = wx.count[x], base = x * wx.stride;
      for (let k = 0; k < n; k++) {
        const o = (y * sw + s + k) * 4, wt = wx.w[base + k];
        r += pm[o] * wt; g += pm[o + 1] * wt; b += pm[o + 2] * wt; a += pm[o + 3] * wt;
      }
      const t = (y * dw + x) * 4; tmp[t] = r; tmp[t + 1] = g; tmp[t + 2] = b; tmp[t + 3] = a;
    }
  }
  // 세로 → (dw × dh), 그리고 un-premultiply
  const wy = makeWeights(sh, dh);
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const s = wy.start[y], n = wy.count[y], base = y * wy.stride;
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < n; k++) {
        const o = ((s + k) * dw + x) * 4, wt = wy.w[base + k];
        r += tmp[o] * wt; g += tmp[o + 1] * wt; b += tmp[o + 2] * wt; a += tmp[o + 3] * wt;
      }
      a = a < 0 ? 0 : a > 255 ? 255 : a; // 링잉으로 범위를 벗어난 값 보정
      const o = (y * dw + x) * 4;
      if (a > 0) {
        const k = 255 / a;
        out[o] = r * k; out[o + 1] = g * k; out[o + 2] = b * k; // Uint8ClampedArray가 0~255로 보정
      }
      out[o + 3] = a;
    }
  }
  return out;
}
