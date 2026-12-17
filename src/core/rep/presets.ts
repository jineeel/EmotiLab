// 대표 이미지 규격. 플랫폼별로 나누어 관리한다. maxBytes 가 null 이면 용량 제한 없음.
export interface RepPreset {
  id: string;
  group: '카카오톡' | 'OGQ';
  name: string;
  width: number;
  height: number;
  maxBytes: number | null;
  fileName: string;
}

export const REP_PRESETS: RepPreset[] = [
  { id: 'kakao-icon', group: '카카오톡', name: '아이콘 이미지', width: 78, height: 78, maxBytes: 16_000, fileName: 'kakao_icon_78x78.png' },
  { id: 'ogq-main', group: 'OGQ', name: '메인 이미지', width: 240, height: 240, maxBytes: null, fileName: 'ogq_main_240x240.png' },
  { id: 'ogq-tab', group: 'OGQ', name: '탭 이미지', width: 96, height: 74, maxBytes: null, fileName: 'ogq_tab_96x74.png' },
];
