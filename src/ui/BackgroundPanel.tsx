import { useEffect, useState } from 'react';

interface Props { bg: string | null; recentColors: string[]; onChange: (bg: string | null) => void; onUseColor: (hex: string) => void }

const DEFAULT_BG = '#ffffff';

/** 캔버스 배경색. 화면 미리보기와 PNG/PSD 저장에 모두 반영된다. 끄면 투명(체크무늬). */
export default function BackgroundPanel({ bg, recentColors, onChange, onUseColor }: Props) {
  const [hex, setHex] = useState(bg ?? DEFAULT_BG);
  useEffect(() => { if (bg) setHex(bg); }, [bg]);
  const commitHex = (v: string) => {
    const t = (v.startsWith('#') ? v : '#' + v).toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(t)) { onChange(t); onUseColor(t); } else setHex(bg ?? DEFAULT_BG);
  };
  return (
    <section className="stroke">
      <h3>배경색</h3>
      <label className="line"><input type="checkbox" checked={!!bg} onChange={(e) => onChange(e.target.checked ? hex.toLowerCase() : null)} /> 배경색 사용 (끄면 투명)</label>
      <div className={bg ? '' : 'dim'}>
        <div className="line">
          <span className="lbl">색상</span>
          <input type="color" value={bg ?? hex} onChange={(e) => onChange(e.target.value)} onBlur={(e) => onUseColor(e.target.value)} />
          <input className="hex" value={hex} maxLength={7} onChange={(e) => setHex(e.target.value)}
            onBlur={(e) => commitHex(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commitHex(hex)} />
        </div>
        {recentColors.length > 0 && (
          <div className="line">
            <span className="lbl">최근</span>
            <div className="swatches">
              {recentColors.map((c) => <button key={c} className="swatch" style={{ background: c }} title={c} onClick={() => { onChange(c); onUseColor(c); }} />)}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
