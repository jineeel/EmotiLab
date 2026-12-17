import { applyPalette, buildPalettes, encodeIndexedPng } from './png';
import { toPng } from './render';

/** 기본 최대 용량(바이트). 프리셋마다 maxBytes 로 따로 정한다. 1KB = 1,000바이트로 안전하게 계산. */
export const SIZE_LIMIT = 150_000;

/** 화질이 좋은 순서. 색 수가 많고 디더링(색 섞기)을 쓰는 쪽이 보기에 좋다. */
const LEVELS = [256, 128, 64, 32, 16];

export interface Fit {
  blob: Blob;
  bytes: number;
  /** 원본(전체 색) 인코딩 용량 */
  originalBytes: number;
  /** 색을 줄였는지. false 이면 화질 손실 없이 그대로 저장 */
  reduced: boolean;
  colors: number; // reduced 일 때 팔레트 색 수(투명 포함)
  dither: boolean;
  /** 모든 단계를 시도해도 제한을 넘음 */
  exceeded: boolean;
  /** 색을 줄였을 때만: 변경 전/후 비교용 */
  before?: HTMLCanvasElement;
  after?: ImageData;
}

/** 먼저 무손실로 시도하고, 제한을 넘을 때만 색 수를 단계적으로 줄인다. */
export async function fitPng(c: HTMLCanvasElement, limit = SIZE_LIMIT): Promise<Fit> {
  const full = await toPng(c);
  if (full.size <= limit) return { blob: full, bytes: full.size, originalBytes: full.size, reduced: false, colors: 0, dither: false, exceeded: false };

  const w = c.width, h = c.height;
  const px = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h);
  const palettes = buildPalettes(px.data, LEVELS);
  let smallest: { png: Uint8Array; colors: number; dither: boolean; preview: Uint8ClampedArray } | null = null;
  for (const n of LEVELS) {
    const pal = palettes.get(n)!;
    for (const dither of [true, false]) {
      const ix = applyPalette(px.data, w, h, pal, dither);
      const png = await encodeIndexedPng(ix, w, h);
      const cand = { png, colors: pal.length / 4, dither, preview: ix.preview };
      if (!smallest || png.length < smallest.png.length) smallest = cand;
      if (png.length <= limit) return done(cand, false);
    }
  }
  return done(smallest!, true);

  function done(r: NonNullable<typeof smallest>, exceeded: boolean): Fit {
    return {
      blob: new Blob([r.png as unknown as BlobPart], { type: 'image/png' }), bytes: r.png.length, originalBytes: full.size,
      reduced: true, colors: r.colors, dither: r.dither, exceeded,
      before: c, after: new ImageData(r.preview as Uint8ClampedArray<ArrayBuffer>, w, h),
    };
  }
}
