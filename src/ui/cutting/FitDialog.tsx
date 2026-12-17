import { useEffect, useRef, useState } from 'react';
import { SIZE_LIMIT } from '../../core/cutting/fit';
import type { Prepared } from '../../core/cutting/export';

const kb = (n: number) => `${(n / 1000).toFixed(1)}KB`;

function Pic({ src }: { src: HTMLCanvasElement | ImageData; }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.width = src.width; el.height = src.height;
    const ctx = el.getContext('2d')!;
    ctx.clearRect(0, 0, el.width, el.height);
    if (src instanceof ImageData) ctx.putImageData(src, 0, 0); else ctx.drawImage(src, 0, 0);
  }, [src]);
  return <canvas ref={ref} />;
}

interface Props { list: Prepared[]; onConfirm: () => void; onCancel: () => void }

/** 150KB를 맞추려고 색을 줄여야 하는 파일만 모아, 저장 전에 변경 전/후를 비교해 보는 창. */
export default function FitDialog({ list, onConfirm, onCancel }: Props) {
  const reduced = list.filter((p) => p.fit.reduced);
  const [sel, setSel] = useState(0);
  const [zoom, setZoom] = useState(false);
  const cur = reduced[Math.min(sel, reduced.length - 1)];
  const exceeded = reduced.filter((p) => p.fit.exceeded).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="modal" role="dialog" aria-modal="true">
      <div className="dialog fitdlg">
        <h2>저장 전 확인 — 용량 {kb(SIZE_LIMIT)} 이하로 맞추기</h2>
        <p className="hint">
          전체 {list.length}개 중 <b>{reduced.length}개</b>는 {kb(SIZE_LIMIT)}를 넘어서 색 수를 줄였습니다.
          나머지 {list.length - reduced.length}개는 화질 손실 없이 그대로 저장됩니다. 목록에서 파일을 눌러 변경 전/후를 비교해 보세요.
        </p>
        {exceeded > 0 && <div className="alert warn">{exceeded}개는 색을 최대한 줄여도 {kb(SIZE_LIMIT)}를 넘습니다. (출력 크기를 줄이면 해결됩니다)</div>}
        <div className="fitbody">
          <ul className="fitlist">
            {reduced.map((p, i) => (
              <li key={p.index}>
                <button className={i === sel ? 'on' : ''} onClick={() => setSel(i)}>
                  <b>{p.index + 1}번</b>
                  <span>{kb(p.fit.originalBytes)} → {kb(p.fit.bytes)}{p.fit.exceeded ? ' ⚠' : ''}</span>
                  <span className="meta">{p.fit.colors}색</span>
                </button>
              </li>
            ))}
          </ul>
          {cur && (
            <div className="fitcmp">
              <label className="line"><input type="checkbox" checked={zoom} onChange={(e) => setZoom(e.target.checked)} /> 2배 확대해서 보기</label>
              <div className={'fitpair' + (zoom ? ' zoom' : '')}>
                <figure><div className="chk"><Pic src={cur.fit.before!} /></div><figcaption>변경 전 · {kb(cur.fit.originalBytes)}</figcaption></figure>
                <figure><div className="chk"><Pic src={cur.fit.after!} /></div><figcaption>변경 후 · {kb(cur.fit.bytes)} · {cur.fit.colors}색{cur.fit.dither ? ' · 디더링' : ''}</figcaption></figure>
              </div>
            </div>
          )}
        </div>
        <div className="line" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onCancel}>취소</button>
          <button className="primary" onClick={onConfirm}>이대로 저장</button>
        </div>
      </div>
    </div>
  );
}
