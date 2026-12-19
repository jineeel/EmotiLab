// 대표 이미지를 저장 가능한 크기로 줄인다. 비율은 유지하고(잘라내지 않음), 투명도를 보존하려고 WebP 로 인코딩한다.
// WebP 인코딩을 지원하지 않는 브라우저는 PNG 로 돌려주므로 그 경우는 더 작게 줄인다.
export async function toThumbDataUrl(file: File, max = 400): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('이미지 파일(PNG, JPG, WebP 등)을 선택해 주세요.');
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('이미지를 읽지 못했습니다. 다른 파일로 시도해 주세요.'); }
  try {
    const render = (limit: number, type: string, q?: number) => {
      const k = Math.min(1, limit / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, 0, 0, c.width, c.height);
      return c.toDataURL(type, q);
    };
    const webp = render(max, 'image/webp', 0.85);
    return webp.startsWith('data:image/webp') ? webp : render(Math.min(max, 300), 'image/png');
  } finally { bmp.close(); }
}
