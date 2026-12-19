import type { CutPreset } from '../types';
import { KAKAO_ANIM } from './kakaoAnim';
import { KAKAO_MINI_ANIM } from './kakaoMiniAnim';
import { KAKAO_MINI_STILL } from './kakaoMiniStill';
import { ETC_ICON } from './etcIcon';
import { KAKAO_STILL } from './kakaoStill';
import { OGQ_STICKER } from './ogqSticker';

// 프리셋 추가: 파일을 만들고 여기에 등록한다. (영역 좌표, 출력 규격, 최대 용량이 데이터로 분리되어 있다)
export const PRESETS: CutPreset[] = [KAKAO_STILL, KAKAO_ANIM, KAKAO_MINI_STILL, KAKAO_MINI_ANIM, OGQ_STICKER, ETC_ICON];
