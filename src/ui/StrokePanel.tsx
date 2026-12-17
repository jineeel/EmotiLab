import { useEffect, useState } from 'react';
import { BLEND_MODES, DEFAULT_STROKE, MAX_STROKE, type StrokePosition, type StrokeSettings } from '../core/effects/types';
import type { LayerNode } from '../core/psd/types';

interface Props {
  layer: LayerNode | null;
  settings: StrokeSettings | undefined;
  error: string | null;
  recentColors: string[];
  onChange: (s: StrokeSettings, field: string) => void;
  onUseColor: (hex: string) => void;
  onReset: () => void;
}

const POSITIONS: [StrokePosition, string][] = [['inside', '안쪽'], ['center', '가운데'], ['outside', '바깥쪽']];

export default function StrokePanel({ layer, settings, error, recentColors, onChange, onUseColor, onReset }: Props) {
  const s = settings ?? { ...DEFAULT_STROKE, enabled: false };
  const [hex, setHex] = useState(s.color);
  useEffect(() => setHex(s.color), [s.color, layer?.id]);

  if (!layer) return <section className="stroke"><h3>획 (Stroke)</h3><p className="hint">레이어를 선택하세요.</p></section>;
  if (layer.kind === 'group') return <section className="stroke"><h3>획 (Stroke)</h3><p className="hint">그룹은 아직 지원하지 않습니다. 개별 레이어를 선택하세요.</p></section>;
  if (!layer.canvas) return <section className="stroke"><h3>획 (Stroke)</h3><p className="hint">픽셀이 없는 레이어입니다.</p></section>;

  const set = (p: Partial<StrokeSettings>) => onChange({ ...s, ...p }, Object.keys(p)[0]);
  const setSize = (n: number) => set({ size: Math.min(MAX_STROKE, Math.max(1, Math.round(n) || 1)) });
  const commitHex = (v: string) => {
    const t = v.startsWith('#') ? v : '#' + v;
    if (/^#[0-9a-f]{6}$/i.test(t)) { set({ color: t.toLowerCase() }); onUseColor(t.toLowerCase()); } else setHex(s.color);
  };

  return (
    <section className="stroke">
      <h3>획 (Stroke) — {layer.name}</h3>
      <label className="line"><input type="checkbox" checked={s.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> 외곽선 사용</label>
      <div className={s.enabled ? '' : 'dim'}>
        <div className="line">
          <span className="lbl">크기</span>
          <input type="range" min={1} max={MAX_STROKE} value={s.size} onChange={(e) => setSize(+e.target.value)} />
          <input type="number" min={1} max={MAX_STROKE} value={s.size} onChange={(e) => setSize(+e.target.value)} /> px
        </div>
        <div className="line">
          <span className="lbl">위치</span>
          {POSITIONS.map(([v, t]) => (
            <label key={v}><input type="radio" name="pos" checked={s.position === v} onChange={() => set({ position: v })} /> {t}</label>
          ))}
        </div>
        <div className="line">
          <span className="lbl">색상</span>
          <input type="color" value={s.color} onChange={(e) => set({ color: e.target.value })} onBlur={(e) => onUseColor(e.target.value)} />
          <input className="hex" value={hex} maxLength={7} onChange={(e) => setHex(e.target.value)}
            onBlur={(e) => commitHex(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commitHex(hex)} />
        </div>
        {recentColors.length > 0 && (
          <div className="line">
            <span className="lbl">최근</span>
            <div className="swatches">
              {recentColors.map((c) => (
                <button key={c} className="swatch" style={{ background: c }} title={c}
                  onClick={() => { set({ color: c }); onUseColor(c); }} />
              ))}
            </div>
          </div>
        )}
        <div className="line">
          <span className="lbl">불투명</span>
          <input type="range" min={0} max={100} value={s.opacity} onChange={(e) => set({ opacity: +e.target.value })} />
          <input type="number" min={0} max={100} value={s.opacity}
            onChange={(e) => set({ opacity: Math.min(100, Math.max(0, Math.round(+e.target.value) || 0)) })} /> %
        </div>
        <div className="line">
          <span className="lbl">혼합</span>
          <select value={s.blendMode} onChange={(e) => set({ blendMode: e.target.value })}>
            {BLEND_MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      <button onClick={onReset} disabled={!settings}>초기화</button>
    </section>
  );
}
