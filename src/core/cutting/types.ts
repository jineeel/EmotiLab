export interface Rect { x: number; y: number; w: number; h: number }

export interface OutputSettings {
  width: number;
  height: number;
  keepAspect: boolean; // 영역 비율 유지(찌그러짐 방지, 남는 공간은 투명)
  center: boolean; // 비율 유지 시 가운데 정렬
  prefix: string; // 파일명 앞부분
}

export interface CutPreset {
  id: string;
  name: string;
  reference: { width: number; height: number }; // 좌표의 기준 이미지 크기
  regions: Rect[]; // 번호 순서
  output: OutputSettings;
  maxBytes: number; // 파일 1개당 최대 용량(바이트)
}

/** 컷팅 대상. PNG 파일 외에 PSD 합성 결과(canvas) 등도 같은 형태로 연결할 수 있다. */
export interface CutSource {
  name: string;
  width: number;
  height: number;
  image: CanvasImageSource;
}
