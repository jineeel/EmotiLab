import { memo, useEffect, useRef } from 'react';
import { drawPreview } from '../../core/cutting/render';
import type { CutSource, OutputSettings, Rect } from '../../core/cutting/types';

interface Props { index: number; source: CutSource; rect: Rect; out: OutputSettings; selected: boolean; onClick: (i: number) => void }

// 영역/출력 설정이 바뀐 썸네일만 다시 그린다
export default memo(function Thumb({ index, source, rect, out, selected, onClick }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { drawPreview(ref.current!, source, rect, out, 84); }, [source, rect.x, rect.y, rect.w, rect.h, out.width, out.height, out.keepAspect, out.center]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button className={'thumb2' + (selected ? ' sel' : '')} onClick={() => onClick(index)} title={`${index + 1}번`}>
      <span className="num">{index + 1}</span>
      <canvas ref={ref} />
    </button>
  );
});
