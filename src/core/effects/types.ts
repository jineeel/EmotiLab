export type StrokePosition = 'inside' | 'center' | 'outside';

// 원본 레이어와 분리된 효과 설정. 레이어 id → StrokeSettings 로 따로 관리한다.
export interface StrokeSettings {
  enabled: boolean;
  size: number; // 1..100 px
  position: StrokePosition;
  color: string; // #rrggbb
  opacity: number; // 0..100 (%)
  blendMode: string; // PSD 혼합 모드 이름 (BLEND_MODES 참고)
}

export const DEFAULT_STROKE: StrokeSettings = {
  enabled: true,
  size: 6,
  position: 'outside',
  color: '#ffffff',
  opacity: 100,
  blendMode: 'normal',
};

export const BLEND_MODES: [string, string][] = [
  ['normal', '표준'], ['darken', '어둡게 하기'], ['multiply', '곱하기'], ['color burn', '색상 번'],
  ['lighten', '밝게 하기'], ['screen', '스크린'], ['color dodge', '색상 닷지'],
  ['overlay', '오버레이'], ['soft light', '소프트 라이트'], ['hard light', '하드 라이트'],
  ['difference', '차이'], ['exclusion', '제외'],
  ['hue', '색조'], ['saturation', '채도'], ['color', '색상'], ['luminosity', '광도'],
];

export const MAX_RECENT_COLORS = 10;

export const MAX_STROKE = 100;

/** 저장소에서 읽은 값은 신뢰하지 않고 범위/형식을 보정한다. 유효하지 않으면 null. */
export function sanitizeStroke(v: unknown): StrokeSettings | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const num = (x: unknown, lo: number, hi: number, d: number) =>
    typeof x === 'number' && isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : d;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : DEFAULT_STROKE.enabled,
    size: num(o.size, 1, MAX_STROKE, DEFAULT_STROKE.size),
    position: o.position === 'inside' || o.position === 'center' || o.position === 'outside' ? o.position : DEFAULT_STROKE.position,
    color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : DEFAULT_STROKE.color,
    opacity: num(o.opacity, 0, 100, DEFAULT_STROKE.opacity),
    blendMode: typeof o.blendMode === 'string' && BLEND_MODES.some(([k]) => k === o.blendMode) ? o.blendMode : DEFAULT_STROKE.blendMode,
  };
}
