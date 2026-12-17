import type { CutSource } from '../cutting/types';

const MAX_MEGAPIXELS = 250;

export async function loadPng(file: File): Promise<CutSource> {
  if (file.type && file.type !== 'image/png') throw new Error('PNG 파일만 열 수 있습니다.');
  // 색/알파 변환 없이 원본 해상도 그대로 디코딩한다
  const bmp = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if ((bmp.width * bmp.height) / 1e6 > MAX_MEGAPIXELS) { bmp.close(); throw new Error('이미지가 너무 큽니다.'); }
  return { name: file.name, width: bmp.width, height: bmp.height, image: bmp };
}
