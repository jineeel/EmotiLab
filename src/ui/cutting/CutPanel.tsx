import { useEffect, useRef, useState } from 'react';
import { MAX_OUTPUT_SIDE, renderOutput } from '../../core/cutting/render';
import type { CutSource, OutputSettings, Rect } from '../../core/cutting/types';

interface Props {
  source: CutSource;
  index: number;
  rect: Rect; // 미리보기에 반영되는(진행 중 포함) 영역
  committed: Rect;
  out: OutputSettings;
  onRect: (r: Rect) => void;
  onResetOne: () => void;
  onResetAll: () => void;
  onOut: (o: OutputSettings) => void;
}

const int = (v: string, lo: number, hi: number, d: number) => { const n = Math.round(+v); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

function Num({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label className="num-in">{label}
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(int(e.target.value, min, max, value))} />
    </label>
  );
}

export default function CutPanel({ source, index, rect, committed, out, onRect, onResetOne, onResetAll, onOut }: Props) {
  const prev = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState<string | null>(null);

  // 선택 영역의 최종 출력 결과(고품질)를 미리보기. 드래그 중에는 잠시 뒤에 갱신한다.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const c = renderOutput(source, rect, out);
        const el = prev.current!; el.width = c.width; el.height = c.height;
        el.getContext('2d')!.drawImage(c, 0, 0); setErr(null);
      } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    }, 80);
    return () => clearTimeout(t);
  }, [source, rect.x, rect.y, rect.w, rect.h, out.width, out.height, out.keepAspect, out.center]); // eslint-disable-line react-hooks/exhaustive-deps

  const outside = rect.x < 0 || rect.y < 0 || rect.x + rect.w > source.width || rect.y + rect.h > source.height;
  return (
    <>
      <section className="stroke">
        <h3>선택 영역 — {index + 1}번</h3>
        <div className="grid4">
          <Num label="X" value={committed.x} min={-source.width} max={source.width * 2} onChange={(x) => onRect({ ...committed, x })} />
          <Num label="Y" value={committed.y} min={-source.height} max={source.height * 2} onChange={(y) => onRect({ ...committed, y })} />
          <Num label="W" value={committed.w} min={1} max={source.width * 2} onChange={(w) => onRect({ ...committed, w })} />
          <Num label="H" value={committed.h} min={1} max={source.height * 2} onChange={(h) => onRect({ ...committed, h })} />
        </div>
        {outside && <div className="alert warn">영역이 이미지 밖으로 나갔습니다. 밖은 투명으로 처리됩니다.</div>}
        <div className="line">
          <button onClick={onResetOne}>이 영역 초기화</button>
          <button onClick={onResetAll}>전체 초기화</button>
        </div>
        <div className="prevbox">
          <canvas ref={prev} style={{ aspectRatio: `${out.width} / ${out.height}` }} />
        </div>
        <div className="meta" style={{ margin: '4px 10px' }}>{rect.w}×{rect.h}px → {out.width}×{out.height}px</div>
        {err && <div className="alert error">{err}</div>}
      </section>
      <section className="stroke">
        <h3>출력 설정</h3>
        <div className="grid4">
          <Num label="가로" value={out.width} min={1} max={MAX_OUTPUT_SIDE} onChange={(width) => onOut({ ...out, width })} />
          <Num label="세로" value={out.height} min={1} max={MAX_OUTPUT_SIDE} onChange={(height) => onOut({ ...out, height })} />
        </div>
        <label className="line"><input type="checkbox" checked={out.keepAspect} onChange={(e) => onOut({ ...out, keepAspect: e.target.checked })} /> 원본 비율 유지 (남는 공간은 투명)</label>
        <label className={'line' + (out.keepAspect ? '' : ' dim')}><input type="checkbox" checked={out.center} onChange={(e) => onOut({ ...out, center: e.target.checked })} /> 중앙 정렬</label>
        <div className="line">
          <span className="lbl" style={{ width: 'auto' }}>파일명</span>
          <input className="hex" style={{ width: 110 }} value={out.prefix} onChange={(e) => onOut({ ...out, prefix: e.target.value })} />
          <span className="meta">_01.png</span>
        </div>
      </section>
    </>
  );
}
