import { useState } from 'react';
import type { LayerNode, PsdDocument } from '../core/psd/types';

interface Props {
  doc: PsdDocument;
  visible: Record<string, boolean>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}

function Row({ node, depth, ...p }: Props & { node: LayerNode; depth: number }) {
  const [open, setOpen] = useState(true);
  const isGroup = node.kind === 'group';
  // PSD는 아래→위 순서. 목록은 위 레이어가 먼저 보이도록 뒤집는다.
  const kids = node.children ? [...node.children].reverse() : [];
  return (
    <>
      <div
        className={'row' + (p.selectedId === node.id ? ' sel' : '')}
        style={{ paddingLeft: 6 + depth * 14 }}
        onClick={() => p.onSelect(node.id)}
      >
        <button className="eye" title="표시/숨김" onClick={(e) => { e.stopPropagation(); p.onToggle(node.id); }}>
          {p.visible[node.id] ? '👁' : '·'}
        </button>
        {isGroup ? (
          <button className="fold" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>{open ? '▾' : '▸'}</button>
        ) : (
          <span className="thumb">{node.thumb && <img src={node.thumb} alt="" />}</span>
        )}
        <span className={'name' + (p.visible[node.id] ? '' : ' off')}>{node.name}</span>
        {node.warnings.length > 0 && <span title={node.warnings.join('\n')}>⚠</span>}
      </div>
      {isGroup && open && kids.map((c) => <Row key={c.id} node={c} depth={depth + 1} {...p} />)}
    </>
  );
}

export default function LayerPanel(props: Props) {
  const roots = [...props.doc.roots].reverse();
  return (
    <section className="layers">
      <h3>레이어</h3>
      <div className="list">
        {roots.map((n) => <Row key={n.id} node={n} depth={0} {...props} />)}
      </div>
    </section>
  );
}
