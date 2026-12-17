import type { LayerNode } from './types';

/** 레이어 id → 클리핑 여부(사용자가 바꾼 값). 없으면 PSD에 저장된 값을 쓴다. */
export type ClipMap = Record<string, boolean>;

export const isClipped = (n: LayerNode, clip: ClipMap) => (n.id in clip ? clip[n.id] : n.clipping);

/** 같은 계층(형제) 레이어를 "기준 레이어 + 그 위에 클리핑된 레이어들"로 묶는다. 아래 → 위 순서. */
export interface Item { node: LayerNode; clipped: LayerNode[] }

/** 클리핑은 일반 레이어끼리만 지원한다(그룹이 기준이거나 그룹을 클리핑하는 경우는 일반 레이어처럼 취급). */
export function plan(nodes: LayerNode[], clip: ClipMap): Item[] {
  const items: Item[] = [];
  for (const n of nodes) {
    const last = items[items.length - 1];
    if (isClipped(n, clip) && n.kind === 'layer' && last && last.node.kind === 'layer') last.clipped.push(n);
    else items.push({ node: n, clipped: [] });
  }
  return items;
}

export interface ClipInfo {
  clipped: boolean; // 현재 실제로 클리핑이 적용됨
  base?: LayerNode; // 적용 중이면 기준 레이어
  canToggle: boolean;
  reason?: string; // 켤 수 없거나 적용되지 않을 때 이유
}

function siblingsOf(nodes: LayerNode[], id: string): LayerNode[] | null {
  for (const n of nodes) {
    if (n.id === id) return nodes;
    if (n.children) { const r = siblingsOf(n.children, id); if (r) return r; }
  }
  return null;
}

export function clipInfo(roots: LayerNode[], clip: ClipMap, id: string): ClipInfo {
  const sib = siblingsOf(roots, id);
  if (!sib) return { clipped: false, canToggle: false };
  const items = plan(sib, clip);
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    if (it.clipped.some((c) => c.id === id)) return { clipped: true, base: it.node, canToggle: true };
    if (it.node.id === id) {
      if (it.node.kind === 'group') return { clipped: false, canToggle: false, reason: '그룹은 클리핑 마스크를 지원하지 않습니다.' };
      const prev = items[k - 1];
      if (!prev) return { clipped: false, canToggle: false, reason: it.node.clipping && isClipped(it.node, clip) ? 'PSD에는 클리핑이 설정되어 있지만 아래에 기준 레이어가 없어 적용되지 않습니다.' : '아래에 기준이 될 레이어가 없습니다.' };
      if (prev.node.kind === 'group') return { clipped: false, canToggle: false, reason: '바로 아래가 그룹이라 클리핑할 수 없습니다.' };
      return { clipped: false, canToggle: true };
    }
  }
  return { clipped: false, canToggle: false };
}
