// PNG 팔레트(색 줄이기) 인코더. 외부 의존성 없음(브라우저 CompressionStream 사용).
// 용량을 맞춰야 할 때만 쓰이며, 알파(투명도)를 유지한 채 색 수를 줄인다.

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function zlib(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate'); // zlib 형식(PNG IDAT 규격과 동일)
  const w = cs.writable.getWriter();
  const done = new Response(cs.readable).arrayBuffer();
  await w.write(data as unknown as BufferSource);
  await w.close();
  return new Uint8Array(await done);
}

/** 1바이트 픽셀 행 필터. adaptive=false 이면 필터 없음(0). */
function filterRows(raw: Uint8Array, w: number, h: number, adaptive: boolean): Uint8Array {
  const out = new Uint8Array((w + 1) * h);
  const cand = [0, 1, 2, 3, 4].map(() => new Uint8Array(w));
  const zeros = new Uint8Array(w);
  for (let y = 0; y < h; y++) {
    const row = raw.subarray(y * w, (y + 1) * w);
    const o = y * (w + 1);
    if (!adaptive) { out[o] = 0; out.set(row, o + 1); continue; }
    const prev = y ? raw.subarray((y - 1) * w, y * w) : zeros;
    for (let i = 0; i < w; i++) {
      const a = i ? row[i - 1] : 0, b = prev[i], c = i ? prev[i - 1] : 0, x = row[i];
      cand[0][i] = x; cand[1][i] = (x - a) & 255; cand[2][i] = (x - b) & 255; cand[3][i] = (x - ((a + b) >> 1)) & 255;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      cand[4][i] = (x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
    }
    let best = 0, bestScore = Infinity;
    for (let f = 0; f < 5; f++) {
      let s = 0; const cf = cand[f];
      for (let i = 0; i < w; i++) { const v = cf[i]; s += v < 128 ? v : 256 - v; }
      if (s < bestScore) { bestScore = s; best = f; }
    }
    out[o] = best; out.set(cand[best], o + 1);
  }
  return out;
}

// ───────── 팔레트 만들기 (median cut, 알파 곱한 색 공간) ─────────

interface Box { s: number; e: number; score: number; axis: number }

/**
 * 투명(알파 0) 픽셀은 팔레트 0번(투명)으로 따로 두고, 나머지 색을 targets 개수만큼 줄인 팔레트들을 한 번에 만든다.
 * 반환: 팔레트(RGBA 순서, 0번이 투명이면 hasTransparent=true).
 */
export function buildPalettes(px: Uint8ClampedArray, targets: number[]): Map<number, Uint8Array> {
  const hist = new Map<number, number>();
  let hasTransparent = false;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) { hasTransparent = true; continue; }
    const k = (px[i] | (px[i + 1] << 8) | (px[i + 2] << 16) | (px[i + 3] << 24)) >>> 0;
    hist.set(k, (hist.get(k) ?? 0) + 1);
  }
  const m = hist.size;
  const P = new Float32Array(m * 4), cnt = new Float64Array(m);
  let j = 0;
  for (const [k, c] of hist) {
    const a = k >>> 24, f = a / 255;
    P[j * 4] = (k & 255) * f; P[j * 4 + 1] = ((k >>> 8) & 255) * f; P[j * 4 + 2] = ((k >>> 16) & 255) * f; P[j * 4 + 3] = a;
    cnt[j++] = c;
  }
  const order = new Uint32Array(m); for (let i = 0; i < m; i++) order[i] = i;

  const evalBox = (b: Box) => {
    const mean = [0, 0, 0, 0]; let tot = 0;
    for (let i = b.s; i < b.e; i++) { const id = order[i], c = cnt[id]; tot += c; for (let ch = 0; ch < 4; ch++) mean[ch] += P[id * 4 + ch] * c; }
    for (let ch = 0; ch < 4; ch++) mean[ch] /= tot || 1;
    const v = [0, 0, 0, 0];
    for (let i = b.s; i < b.e; i++) { const id = order[i], c = cnt[id]; for (let ch = 0; ch < 4; ch++) { const d = P[id * 4 + ch] - mean[ch]; v[ch] += c * d * d; } }
    let axis = 0; for (let ch = 1; ch < 4; ch++) if (v[ch] > v[axis]) axis = ch;
    b.axis = axis; b.score = b.e - b.s > 1 ? v[0] + v[1] + v[2] + v[3] : 0;
  };

  const snapshot = (boxes: Box[]): Uint8Array => {
    const n = boxes.length + (hasTransparent ? 1 : 0);
    const pal = new Uint8Array(n * 4); let o = hasTransparent ? 4 : 0;
    for (const b of boxes) {
      const sum = [0, 0, 0, 0]; let tot = 0;
      for (let i = b.s; i < b.e; i++) { const id = order[i], c = cnt[id]; tot += c; for (let ch = 0; ch < 4; ch++) sum[ch] += P[id * 4 + ch] * c; }
      const a = sum[3] / (tot || 1);
      const f = a > 0 ? 255 / a : 0;
      for (let ch = 0; ch < 3; ch++) pal[o + ch] = Math.min(255, Math.max(0, Math.round((sum[ch] / (tot || 1)) * f)));
      pal[o + 3] = Math.min(255, Math.max(1, Math.round(a))); o += 4;
    }
    return pal;
  };

  const result = new Map<number, Uint8Array>();
  const sorted = [...new Set(targets)].sort((a, b) => a - b);
  const boxes: Box[] = [];
  if (m > 0) { const b0: Box = { s: 0, e: m, score: 0, axis: 0 }; evalBox(b0); boxes.push(b0); }
  for (const t of sorted) {
    const want = Math.max(1, t - (hasTransparent ? 1 : 0));
    while (boxes.length < want) {
      let bi = -1, bs = 0;
      for (let i = 0; i < boxes.length; i++) if (boxes[i].score > bs) { bs = boxes[i].score; bi = i; }
      if (bi < 0) break; // 더 나눌 수 없음(고유 색이 적음)
      const b = boxes[bi], ch = b.axis;
      const sub = order.subarray(b.s, b.e);
      sub.sort((x, y) => P[x * 4 + ch] - P[y * 4 + ch]);
      let tot = 0; for (let i = b.s; i < b.e; i++) tot += cnt[order[i]];
      let acc = 0, cut = b.s + 1;
      for (let i = b.s; i < b.e - 1; i++) { acc += cnt[order[i]]; cut = i + 1; if (acc >= tot / 2) break; }
      const left: Box = { s: b.s, e: cut, score: 0, axis: 0 }, right: Box = { s: cut, e: b.e, score: 0, axis: 0 };
      evalBox(left); evalBox(right);
      boxes.splice(bi, 1, left, right);
    }
    result.set(t, snapshot(boxes));
  }
  return result;
}

// ───────── 팔레트에 맞춰 픽셀 변환 ─────────

export interface Indexed { palette: Uint8Array; indices: Uint8Array; preview: Uint8ClampedArray }

export function applyPalette(px: Uint8ClampedArray, w: number, h: number, palette: Uint8Array, dither: boolean): Indexed {
  const n = palette.length / 4;
  const hasT = palette[3] === 0;
  const start = hasT ? 1 : 0;
  const PP = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const f = palette[i * 4 + 3] / 255; PP[i * 4] = palette[i * 4] * f; PP[i * 4 + 1] = palette[i * 4 + 1] * f; PP[i * 4 + 2] = palette[i * 4 + 2] * f; PP[i * 4 + 3] = palette[i * 4 + 3]; }
  const nearest = (r: number, g: number, b: number, a: number) => {
    let best = start, bd = Infinity;
    for (let i = start; i < n; i++) {
      const dr = r - PP[i * 4], dg = g - PP[i * 4 + 1], db = b - PP[i * 4 + 2], da = a - PP[i * 4 + 3];
      const d = dr * dr + dg * dg + db * db + da * da;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const indices = new Uint8Array(w * h);
  const cache = new Map<number, number>();
  // 오차 확산(Floyd–Steinberg)은 색(RGB)에만 적용. 알파에는 퍼뜨리지 않는다.
  let cur = new Float32Array((w + 2) * 3), nxt = new Float32Array((w + 2) * 3);
  for (let y = 0; y < h; y++) {
    nxt.fill(0);
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4, a = px[p + 3];
      if (a === 0) { indices[y * w + x] = 0; continue; }
      const f = a / 255;
      let r = px[p] * f, g = px[p + 1] * f, b = px[p + 2] * f;
      let idx: number;
      if (!dither) {
        const key = (px[p] | (px[p + 1] << 8) | (px[p + 2] << 16) | (a << 24)) >>> 0;
        const c = cache.get(key);
        if (c !== undefined) idx = c; else { idx = nearest(r, g, b, a); cache.set(key, idx); }
      } else {
        const e = (x + 1) * 3;
        r = Math.min(a, Math.max(0, r + cur[e])); g = Math.min(a, Math.max(0, g + cur[e + 1])); b = Math.min(a, Math.max(0, b + cur[e + 2]));
        idx = nearest(r, g, b, a);
        const er = r - PP[idx * 4], eg = g - PP[idx * 4 + 1], eb = b - PP[idx * 4 + 2];
        const spread = (arr: Float32Array, at: number, k: number) => { arr[at] += er * k; arr[at + 1] += eg * k; arr[at + 2] += eb * k; };
        spread(cur, e + 3, 7 / 16);
        spread(nxt, e - 3, 3 / 16); spread(nxt, e, 5 / 16); spread(nxt, e + 3, 1 / 16);
      }
      indices[y * w + x] = idx;
    }
    [cur, nxt] = [nxt, cur];
  }
  const preview = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const k = indices[i] * 4; preview[i * 4] = palette[k]; preview[i * 4 + 1] = palette[k + 1]; preview[i * 4 + 2] = palette[k + 2]; preview[i * 4 + 3] = palette[k + 3]; }
  return { palette, indices, preview };
}

/** 팔레트 PNG(8비트 인덱스 + 알파 tRNS)로 인코딩. 필터 없음/적응형 중 작은 쪽을 쓴다. */
export async function encodeIndexedPng(ix: Indexed, w: number, h: number): Promise<Uint8Array> {
  const n = ix.palette.length / 4;
  const ihdr = new Uint8Array(13); const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 3;
  const plte = new Uint8Array(n * 3), trns = new Uint8Array(n);
  let lastNonOpaque = -1;
  for (let i = 0; i < n; i++) { plte[i * 3] = ix.palette[i * 4]; plte[i * 3 + 1] = ix.palette[i * 4 + 1]; plte[i * 3 + 2] = ix.palette[i * 4 + 2]; trns[i] = ix.palette[i * 4 + 3]; if (trns[i] !== 255) lastNonOpaque = i; }
  const [a, b] = await Promise.all([zlib(filterRows(ix.indices, w, h, false)), zlib(filterRows(ix.indices, w, h, true))]);
  const idat = a.length <= b.length ? a : b;
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('PLTE', plte),
    ...(lastNonOpaque >= 0 ? [chunk('tRNS', trns.subarray(0, lastNonOpaque + 1))] : []),
    chunk('IDAT', idat), chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
