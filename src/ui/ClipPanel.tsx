import { clipInfo, type ClipMap } from '../core/psd/clip';
import type { LayerNode } from '../core/psd/types';

interface Props { roots: LayerNode[]; layer: LayerNode | null; clip: ClipMap; onToggle: (clipped: boolean) => void }

/** 선택한 레이어를 바로 아래 레이어의 모양 안에만 보이게 하는 클리핑 마스크 (포토샵과 같은 규칙). */
export default function ClipPanel({ roots, layer, clip, onToggle }: Props) {
  if (!layer) return null;
  const info = clipInfo(roots, clip, layer.id);
  return (
    <section className="stroke">
      <h3>클리핑 마스크 — {layer.name}</h3>
      <label className={'line' + (info.canToggle ? '' : ' dim')}>
        <input type="checkbox" checked={info.clipped} disabled={!info.canToggle} onChange={(e) => onToggle(e.target.checked)} /> 아래 레이어에 클리핑
      </label>
      {info.clipped && info.base && <p className="hint">기준 레이어: {info.base.name} (이 레이어의 불투명한 영역 안에서만 보임)</p>}
      {!info.canToggle && info.reason && <p className="hint">{info.reason}</p>}
    </section>
  );
}
