import type { ClipMap } from '../core/psd/clip';
import type { StrokeSettings } from '../core/effects/types';

/** 사용자가 바꾼 모든 편집 값. 원본 PSD와 분리되어 있고 실행 취소 이력의 한 단위다. */
export interface Edit {
  strokes: Record<string, StrokeSettings>; // 레이어 id → 외곽선
  clip: ClipMap; // 레이어 id → 클리핑 여부(PSD 값을 덮어쓴 것만)
  bg: string | null; // 배경색 #rrggbb, null 이면 투명
}

export const EMPTY_EDIT: Edit = { strokes: {}, clip: {}, bg: null };
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
