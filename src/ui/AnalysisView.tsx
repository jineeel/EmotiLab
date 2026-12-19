import { useMemo, useRef, useState } from 'react';
import { ANALYSIS_SIZES, emptyEntries, normKeyword, type Analysis } from '../storage/notesStore';

type View = 'split' | 'merge'; // split: 텍스트 있음/없음을 따로 순위, merge: 같은 키워드는 합쳐서
type Kind = 'all' | 'text' | 'notext';

interface Row { rank: number; label: string; noText: boolean | null; count: number; share: number; textN: number; noTextN: number }

/** 키워드 집계. split 에서는 "사랑해(글자)"와 "사랑해(글자 없음)"를 서로 다른 항목으로 센다. */
export function rank(list: Analysis[], view: View, kind: Kind): { rows: Row[]; total: number; textTotal: number; noTextTotal: number } {
  const map = new Map<string, { label: string; noText: boolean | null; textN: number; noTextN: number }>();
  let total = 0, textTotal = 0, noTextTotal = 0;
  for (const a of list) for (const e of a.entries) {
    const n = normKeyword(e.keyword);
    if (!n) continue;
    if (kind === 'text' && e.noText) continue;
    if (kind === 'notext' && !e.noText) continue;
    total++; if (e.noText) noTextTotal++; else textTotal++;
    const key = view === 'split' ? n + (e.noText ? '|0' : '|1') : n;
    const cur = map.get(key) ?? { label: e.keyword.trim().replace(/\s+/g, ' '), noText: view === 'split' ? e.noText : null, textN: 0, noTextN: 0 };
    if (e.noText) cur.noTextN++; else cur.textN++;
    map.set(key, cur);
  }
  const arr = [...map.values()].map((v) => ({ ...v, count: v.textN + v.noTextN })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));
  const rows: Row[] = arr.map((v, i) => ({ ...v, share: total ? (v.count / total) * 100 : 0, rank: i > 0 && arr[i - 1].count === v.count ? 0 : i + 1 }));
  for (let i = 0; i < rows.length; i++) if (rows[i].rank === 0) rows[i].rank = rows[i - 1].rank; // 동점은 같은 순위
  return { rows, total, textTotal, noTextTotal };
}
const pct = (n: number) => Number(n.toFixed(1));
const filled = (a: Analysis) => a.entries.filter((e) => e.keyword.trim() !== '').length;

export default function AnalysisView({ analyses, editId, setEditId, onEdit, onDelete, onAdd }: {
  analyses: Analysis[]; editId: string | null; setEditId: (id: string | null) => void;
  onEdit: (id: string, patch: Partial<Analysis>) => void; onDelete: (id: string) => void; onAdd: () => void;
}) {
  const [off, setOff] = useState<Set<string>>(new Set()); // 통계에서 제외한 이모티콘
  const target = analyses.find((a) => a.id === editId) ?? null;

  // 자주 쓰는 키워드(입력 도우미): 저장된 모든 분석 기준
  const frequent = useMemo(() => rank(analyses, 'merge', 'all').rows.slice(0, 24), [analyses]);

  if (target) return <Editor key={target.id} a={target} frequent={frequent.map((r) => ({ label: r.label, count: r.count }))} onBack={() => setEditId(null)} onEdit={(p) => onEdit(target.id, p)} onDelete={() => onDelete(target.id)} />;
  return <Dashboard analyses={analyses} off={off} setOff={setOff} onOpen={setEditId} onAdd={onAdd} />;
}

/* ───────── 대시보드 ───────── */
function Dashboard({ analyses, off, setOff, onOpen, onAdd }: { analyses: Analysis[]; off: Set<string>; setOff: (s: Set<string>) => void; onOpen: (id: string) => void; onAdd: () => void }) {
  const [view, setView] = useState<View>('split');
  const [kind, setKind] = useState<Kind>('all');
  const [limit, setLimit] = useState(15);
  const used = analyses.filter((a) => !off.has(a.id));
  const { rows, total, textTotal, noTextTotal } = useMemo(() => rank(used, view, kind), [used, view, kind]);
  const all = useMemo(() => rank(used, view, 'all'), [used, view]);
  const top = rows[0];
  const max = top?.count ?? 1;
  const shown = rows.slice(0, limit === 0 ? rows.length : limit);
  const toggle = (id: string) => { const n = new Set(off); if (n.has(id)) n.delete(id); else n.add(id); setOff(n); };
  const topCols = rows.slice(0, 10);
  const colMax = Math.max(1, ...topCols.map((r) => r.count));
  // 키워드가 몇 번씩 나왔는지(1회/2회/3회/4회 이상) 분포
  const dist = [1, 2, 3, 4].map((n) => ({ n, v: all.rows.filter((r) => (n === 4 ? r.count >= 4 : r.count === n)).length }));
  const distMax = Math.max(1, ...dist.map((d) => d.v));
  const perPack = used.map((a) => {
    const f = a.entries.filter((e) => e.keyword.trim());
    return { id: a.id, name: a.name.trim() || '이름 없음', t: f.filter((e) => !e.noText).length, nt: f.filter((e) => e.noText).length };
  });
  const noTextPct = all.total ? pct((all.noTextTotal / all.total) * 100) : 0;

  if (analyses.length === 0) return <div className="an-wrap"><div className="notes-empty">📊<br />다른 사람의 이모티콘 키워드를 입력하면<br />어떤 키워드가 많이 쓰였는지 그래프와 순위로 보여드려요.<br /><button className="primary" onClick={onAdd}>＋ 첫 이모티콘 분석하기</button></div></div>;

  return (
    <div className="an-wrap">
      <section className="an-packs">
        <h4>분석한 이모티콘 <span className="meta">체크한 것만 통계에 포함</span></h4>
        <div className="an-chips">
          {analyses.map((a) => (
            <div key={a.id} className={'an-pack' + (off.has(a.id) ? ' off' : '')}>
              <label><input type="checkbox" checked={!off.has(a.id)} onChange={() => toggle(a.id)} /> <b>{a.name.trim() || '이름 없음'}</b></label>
              <span className="meta">{filled(a)}/{a.size}</span>
              <button onClick={() => onOpen(a.id)} title="키워드 입력·수정">✎</button>
            </div>
          ))}
        </div>
      </section>

      <section className="an-stats">
        <div className="an-stat"><span>분석한 이모티콘</span><b>{used.length}<small>세트</small></b></div>
        <div className="an-stat"><span>입력된 키워드</span><b>{all.total}<small>개</small></b></div>
        <div className="an-stat"><span>서로 다른 키워드</span><b>{all.rows.length}<small>종</small></b></div>
        <div className="an-stat an-donutcard">
          <div className="donut" style={{ background: `conic-gradient(var(--notext) 0 ${noTextPct}%, var(--accent-strong) 0 100%)` }}><i /></div>
          <div className="legend">
            <span><u className="dot txt" />글자 있음 {all.textTotal}개</span>
            <span><u className="dot nt" />글자 없음 {all.noTextTotal}개 <b>({noTextPct}%)</b></span>
          </div>
        </div>
      </section>

      <section className="an-charts">
        <div className="an-chart wide">
          <h4>📈 TOP {topCols.length || 10} 키워드 <span className="meta">{view === 'split' ? '글자 구분' : '합쳐서'} · {kind === 'all' ? '전체' : kind === 'text' ? '글자 있음' : '글자 없음'}</span></h4>
          {topCols.length === 0 ? <div className="meta">표시할 키워드가 없어요.</div> : (
            <div className="cols">
              {topCols.map((r, i) => (
                <div className="col" key={r.label + r.noText + i} title="">
                  <b>{r.count}</b>
                  <div className="colbar">
                    {view === 'merge'
                      ? <><i className="nt" style={{ height: (r.noTextN / colMax) * 100 + '%' }} /><i className="txt" style={{ height: (r.textN / colMax) * 100 + '%' }} /></>
                      : <i className={r.noText ? 'nt' : 'txt'} style={{ height: (r.count / colMax) * 100 + '%' }} />}
                  </div>
                  <span className="clab">{r.label}</span>
                  {r.noText === true && <span className="csub nt">글자 없음</span>}
                  {r.noText === false && <span className="csub">글자</span>}
                </div>
              ))}
            </div>
          )}
          <div className="clegend"><span><u className="dot txt" />글자 있음</span><span><u className="dot nt" />글자 없음</span></div>
        </div>

        <div className="an-chart">
          <h4>🧩 세트별 글자 구성</h4>
          <ul className="packbars">
            {perPack.map((p) => {
              const tot = p.t + p.nt;
              return (
                <li key={p.id}>
                  <span className="pn">{p.name}</span>
                  <span className="stack">
                    <i className="txt" style={{ width: tot ? (p.t / tot) * 100 + '%' : '0%' }}>{p.t > 0 ? p.t : ''}</i>
                    <i className="nt" style={{ width: tot ? (p.nt / tot) * 100 + '%' : '0%' }}>{p.nt > 0 ? p.nt : ''}</i>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="an-chart">
          <h4>📊 키워드 반복 횟수 분포</h4>
          <div className="cols small">
            {dist.map((d) => (
              <div className="col" key={d.n}>
                <b>{d.v}</b>
                <div className="colbar"><i className="txt" style={{ height: (d.v / distMax) * 100 + '%' }} /></div>
                <span className="clab">{d.n === 4 ? '4회+' : d.n + '회'}</span>
              </div>
            ))}
          </div>
          <div className="meta" style={{ marginTop: 6 }}>여러 이모티콘에서 겹치는 키워드가 많을수록 오른쪽 막대가 커져요.</div>
        </div>
      </section>

      <section className="an-rank">
        <div className="an-rankhead">
          <h4>🏆 키워드 순위{top && <span className="meta"> · 1위 <b className="top1">{top.label}</b> {top.count}회</span>}</h4>
          <div className="an-ctrls">
            <div className="modes">
              <button className={view === 'split' ? 'on' : ''} onClick={() => setView('split')} title="'사랑해' 글자 이모티콘과 글자 없이 사랑을 표현한 이모티콘을 따로 셉니다">글자 구분</button>
              <button className={view === 'merge' ? 'on' : ''} onClick={() => setView('merge')} title="같은 키워드는 글자 유무와 관계없이 합칩니다">합쳐서</button>
            </div>
            <div className="modes">
              {([['all', '전체'], ['text', '글자 있음'], ['notext', '글자 없음']] as const).map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}
            </div>
            <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              <option value={10}>TOP 10</option><option value={15}>TOP 15</option><option value={30}>TOP 30</option><option value={0}>전체</option>
            </select>
          </div>
        </div>
        {view === 'split' && <p className="hint">같은 키워드라도 <span className="tag txt">글자</span>와 <span className="tag nt">글자 없음</span>은 별도 순위로 집계해요.</p>}
        {rows.length === 0
          ? <div className="notes-empty">조건에 맞는 키워드가 없어요.</div>
          : <ol className="an-bars">
            {shown.map((r, i) => (
              <li key={r.label + r.noText + i} className={r.rank <= 3 ? 'top' : ''}>
                <span className={'rk r' + Math.min(r.rank, 4)}>{r.rank}</span>
                <span className="lab">
                  {r.label}
                  {r.noText === true && <span className="tag nt">글자 없음</span>}
                  {r.noText === false && <span className="tag txt">글자</span>}
                  {r.noText === null && r.noTextN > 0 && <span className="tag mix">글자 {r.textN} · 없음 {r.noTextN}</span>}
                </span>
                <span className="bar">
                  {view === 'merge'
                    ? <><i className="txt" style={{ width: (r.textN / max) * 100 + '%' }} /><i className="nt" style={{ width: (r.noTextN / max) * 100 + '%' }} /></>
                    : <i className={r.noText ? 'nt' : 'txt'} style={{ width: (r.count / max) * 100 + '%' }} />}
                </span>
                <span className="cnt"><b>{r.count}</b>회 <small>{pct(r.share)}%</small></span>
              </li>
            ))}
          </ol>}
        {rows.length > shown.length && <div className="meta" style={{ marginTop: 8 }}>외 {rows.length - shown.length}개 키워드 (TOP 선택에서 '전체'로 보기)</div>}
        {kind !== 'all' && <div className="meta" style={{ marginTop: 6 }}>{kind === 'text' ? '글자 있음' : '글자 없음'} {total}개 기준 비율 (글자 {textTotal} · 없음 {noTextTotal})</div>}
      </section>
    </div>
  );
}

/* ───────── 키워드 입력 ───────── */
function Editor({ a, frequent, onBack, onEdit, onDelete }: { a: Analysis; frequent: { label: string; count: number }[]; onBack: () => void; onEdit: (p: Partial<Analysis>) => void; onDelete: () => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const setEntry = (i: number, patch: Partial<Analysis['entries'][number]>) => onEdit({ entries: a.entries.map((e, k) => (k === i ? { ...e, ...patch } : e)) });
  const changeSize = (n: number) => {
    if (n === a.size) return;
    if (n < a.size && a.entries.slice(n).some((e) => e.keyword.trim()) && !window.confirm(`${n}개로 줄이면 ${n + 1}번 이후 입력한 키워드가 지워져요. 계속할까요?`)) return;
    const entries = emptyEntries(n).map((blank, i) => a.entries[i] ?? blank);
    onEdit({ size: n, entries });
  };
  const pick = (label: string) => {
    // 선택한 칸이 비어 있으면 거기에, 아니면 처음 빈 칸에 넣는다
    let i = a.entries[active]?.keyword.trim() === '' ? active : a.entries.findIndex((e) => e.keyword.trim() === '');
    if (i < 0) i = active;
    setEntry(i, { keyword: label });
    const next = a.entries.findIndex((e, k) => k > i && e.keyword.trim() === '');
    const to = next >= 0 ? next : i;
    setActive(to); refs.current[to]?.focus();
  };
  return (
    <div className="an-editor">
      <div className="an-edhead">
        <button onClick={onBack}>← 대시보드</button>
        <input className="an-name" placeholder="분석할 이모티콘 이름" value={a.name} onChange={(e) => onEdit({ name: e.target.value })} />
        <select value={a.size} onChange={(e) => changeSize(Number(e.target.value))} title="이모티콘 개수">
          {ANALYSIS_SIZES.map((n) => <option key={n} value={n}>{n}개</option>)}
        </select>
        <span className="meta">{filled(a)}/{a.size} 입력</span>
        <span className="spacer" />
        <button className="danger" onClick={onDelete}>삭제</button>
      </div>
      <p className="hint">이모티콘마다 <b>표현하려는 키워드</b>(예: 사랑해, 졸려)를 적어요. 글자 없이 표정·동작만으로 표현했다면 <b>글자 없음</b>을 체크하세요. 같은 키워드라도 글자 유무에 따라 따로 집계됩니다.</p>
      {frequent.length > 0 && (
        <div className="an-freq">
          <span className="meta">자주 쓰는 키워드 (눌러서 입력)</span>
          <div>{frequent.map((f) => <button key={f.label} onClick={() => pick(f.label)}>{f.label} <small>{f.count}</small></button>)}</div>
        </div>
      )}
      <ol className="an-slots">
        {a.entries.map((e, i) => (
          <li key={i} className={(e.noText ? 'nt ' : '') + (i === active ? 'act' : '')}>
            <span className="no">{i + 1}</span>
            <input
              ref={(el) => { refs.current[i] = el; }} list="an-keywords" placeholder="키워드" value={e.keyword}
              onFocus={() => setActive(i)} onChange={(ev) => setEntry(i, { keyword: ev.target.value })}
              onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.nativeEvent.isComposing) refs.current[i + 1]?.focus(); }}
            />
            <label className="ntbox" title="글자 없이 표정·동작만으로 표현한 이모티콘"><input type="checkbox" checked={e.noText} onChange={(ev) => setEntry(i, { noText: ev.target.checked })} /> 글자 없음</label>
          </li>
        ))}
      </ol>
      <datalist id="an-keywords">{frequent.map((f) => <option key={f.label} value={f.label} />)}</datalist>
    </div>
  );
}
