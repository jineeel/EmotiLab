export interface LayerNode {
  id: string;
  name: string;
  kind: 'group' | 'layer';
  hidden: boolean;
  clipping: boolean; // PSD에 저장된 클리핑 마스크 여부(아래 레이어에 맞춰 잘림)
  opacity: number; // 0..1
  blendMode: string; // PSD blend mode name
  left: number;
  top: number;
  width: number;
  height: number;
  canvas?: HTMLCanvasElement; // 원본 픽셀(읽기 전용으로 취급). 레이어 경계 크기만 보관
  thumb?: string;
  children?: LayerNode[];
  warnings: string[];
}

export interface PsdDocument {
  fileName: string;
  width: number;
  height: number;
  roots: LayerNode[]; // 아래 → 위 순서(PSD 순서 그대로)
  warnings: string[]; // 문서 전체 경고
}
