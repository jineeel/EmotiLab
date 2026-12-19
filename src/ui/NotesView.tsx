import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CHECKLIST_SIZE, doneCount, emptyItems, loadNotes, newId, percent, saveNotes, textCount,
  PLAN_TYPES, planTypeOf, emptyEntries, normKeyword, type Analysis, type Memo, type NotesData, type Plan,
} from '../storage/notesStore';
import AnalysisView, { rank } from './AnalysisView';
import { toThumbDataUrl } from '../core/io/thumb';

type Tab = 'memo' | 'plan' | 'analysis';
type Filter = 'all' | 'todo' | 'done';
const SUGGEST_COUNT = 20; // 추천 키워드 개수
const PLAN_PAGE_SIZE = 7; // 기획 카드 한 페이지에 보이는 개수

const fmt = (t: number) => new Date(t).toLocaleString('ko-KR', { year: '2-digit', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const planName = (p: Plan) => p.name.trim() || '이름 없는 기획';

export default function NotesView() {
  const [data, setData] = useState<NotesData>(loadNotes);
  const [tab, setTab] = useState<Tab>('plan');
  const [memoId, setMemoId] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const first = useRef(true);

  // 데이터가 바뀔 때마다 저장 (처음 불러온 직후는 건너뜀)
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSaveErr(saveNotes(data));
  }, [data]);

  const addMemo = () => {
    const now = Date.now();
    const m: Memo = { id: newId(), title: '', body: '', createdAt: now, updatedAt: now };
    setData((d) => ({ ...d, memos: [m, ...d.memos] })); setTab('memo'); setMemoId(m.id);
  };
  const addPlan = () => {
    const now = Date.now();
    const p: Plan = { id: newId(), name: '', image: '', types: [], character: '', personality: '', concept: '', memo: '', items: emptyItems(), createdAt: now, updatedAt: now };
    setData((d) => ({ ...d, plans: [p, ...d.plans] })); setTab('plan'); setPage(1); setPlanId(p.id);
  };
  const addAnalysis = () => {
    const now = Date.now();
    const a: Analysis = { id: newId(), name: '', size: 32, entries: emptyEntries(32), createdAt: now, updatedAt: now };
    setData((d) => ({ ...d, analyses: [a, ...d.analyses] })); setTab('analysis'); setAnalysisId(a.id);
  };
  const editAnalysis = (id: string, patch: Partial<Analysis>) =>
    setData((d) => ({ ...d, analyses: d.analyses.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: Date.now() } : a)) }));
  const delAnalysis = (id: string) => {
    const a = data.analyses.find((x) => x.id === id);
    if (!a || !window.confirm(`'${a.name.trim() || '이름 없음'}' 분석을 삭제할까요? 되돌릴 수 없습니다.`)) return;
    setData((d) => ({ ...d, analyses: d.analyses.filter((x) => x.id !== id) })); setAnalysisId(null);
  };
  const editMemo = (id: string, patch: Partial<Memo>) =>
    setData((d) => ({ ...d, memos: d.memos.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: Date.now() } : m)) }));
  const editPlan = (id: string, patch: Partial<Plan>) =>
    setData((d) => ({ ...d, plans: d.plans.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: Date.now() } : p)) }));
  const delMemo = (id: string) => {
    const m = data.memos.find((x) => x.id === id);
    if (!m || !window.confirm(`'${m.title.trim() || '제목 없음'}' 메모를 삭제할까요? 되돌릴 수 없습니다.`)) return;
    setData((d) => ({ ...d, memos: d.memos.filter((x) => x.id !== id) })); setMemoId(null);
  };
  const delPlan = (id: string) => {
    const p = data.plans.find((x) => x.id === id);
    if (!p || !window.confirm(`'${planName(p)}' 기획을 삭제할까요? 체크리스트도 함께 삭제되며 되돌릴 수 없습니다.`)) return;
    setData((d) => ({ ...d, plans: d.plans.filter((x) => x.id !== id) })); setPlanId(null);
  };

  const pages = Math.max(1, Math.ceil(data.plans.length / PLAN_PAGE_SIZE));
  const curPage = Math.min(page, pages); // 삭제로 페이지 수가 줄어도 범위 안에 유지
  const pagePlans = data.plans.slice((curPage - 1) * PLAN_PAGE_SIZE, curPage * PLAN_PAGE_SIZE);
  // 이모티콘 분석에서 많이 나온 키워드 (글자 유무와 관계없이 합산)
  const suggestions = useMemo(() => rank(data.analyses, 'merge', 'all').rows.slice(0, SUGGEST_COUNT).map((r) => ({ label: r.label, count: r.count })), [data.analyses]);
  const memo = data.memos.find((m) => m.id === memoId) ?? null;
  const plan = data.plans.find((p) => p.id === planId) ?? null;

  return (
    <div className="notes">
      <div className="cutbar notesbar">
        <div className="modes">
          <button className={tab === 'plan' ? 'on' : ''} onClick={() => setTab('plan')}>🐣 이모티콘 기획 ({data.plans.length})</button>
          <button className={tab === 'memo' ? 'on' : ''} onClick={() => setTab('memo')}>💡 아이디어 메모 ({data.memos.length})</button>
          <button className={tab === 'analysis' ? 'on' : ''} onClick={() => setTab('analysis')}>📊 이모티콘 분석 ({data.analyses.length})</button>
        </div>
        <button className="primary" onClick={tab === 'plan' ? addPlan : tab === 'analysis' ? addAnalysis : addMemo}>＋ 새 {tab === 'plan' ? '기획' : tab === 'analysis' ? '분석' : '메모'}</button>
        <span className="spacer" />
        {saveErr ? <span className="meta err">저장 실패: {saveErr}</span> : <span className="meta">자동 저장 · 이 브라우저에만 보관</span>}
      </div>

      {tab === 'memo' && (
        <div className="memowrap">
          <div className="memolist">
            {data.memos.length === 0 && <div className="notes-empty">💡<br />떠오르는 소재나 대사를 자유롭게 적어보세요.<br /><button onClick={addMemo}>＋ 첫 메모 쓰기</button></div>}
            {data.memos.map((m) => (
              <button key={m.id} className={'memoitem' + (m.id === memoId ? ' on' : '')} onClick={() => setMemoId(m.id)}>
                <strong>{m.title.trim() || '제목 없음'}</strong>
                <span className="snip">{m.body.trim().slice(0, 60) || '내용 없음'}</span>
                <span className="when">{fmt(m.updatedAt)}</span>
              </button>
            ))}
          </div>
          <div className="memoedit">
            {memo ? <>
              <input className="titlein" placeholder="제목" value={memo.title} onChange={(e) => editMemo(memo.id, { title: e.target.value })} />
              <div className="dates">작성 {fmt(memo.createdAt)} · 수정 {fmt(memo.updatedAt)}</div>
              <textarea className="bodyin" placeholder="소재, 상황, 대사, 콘셉트… 무엇이든 적어보세요." value={memo.body} onChange={(e) => editMemo(memo.id, { body: e.target.value })} />
              <div><button className="danger" onClick={() => delMemo(memo.id)}>메모 삭제</button></div>
            </> : <div className="notes-empty">왼쪽에서 메모를 고르거나 새로 만드세요.</div>}
          </div>
        </div>
      )}

      {tab === 'plan' && !plan && (
        <div className="planlist">
          <div className="plangrid">
            {data.plans.length === 0 && <div className="notes-empty">🐣<br />아직 기획이 없어요. 이모티콘 하나를 기획해 보세요.<br /><button onClick={addPlan}>＋ 첫 기획 만들기</button></div>}
            {pagePlans.map((p) => {
              const d = doneCount(p), pc = percent(d);
              return (
                <button key={p.id} className="plancard" onClick={() => setPlanId(p.id)}>
                  <span className="phead">
                    <span className="pthumb">{p.image ? <img src={p.image} alt="" /> : <span>🐣</span>}</span>
                    <span className="pinfo">
                      <strong className="pname">{planName(p)}</strong>
                      <span className="pchar">{p.character.trim() || '캐릭터 / 소재 미입력'}</span>
                      <span className="ptypes">
                        {p.types.length === 0 && <span className="ptype none">타입 미정</span>}
                        {p.types.map((id) => <span key={id} className="ptype">{planTypeOf(id)?.short}</span>)}
                      </span>
                    </span>
                  </span>
                  <div className="pbar"><i style={{ width: pc + '%' }} /></div>
                  <span className="pstat"><b>{pc}%</b> · {d}/{CHECKLIST_SIZE} 완료</span>
                  <span className="pcheck">
                    {p.items.map((it, i) => (
                      <span key={i} className={'pi' + (it.done ? ' done' : '') + (it.text.trim() ? '' : ' blank')}>
                        <em>{i + 1}</em>{it.text.trim() || '—'}
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          {data.plans.length > PLAN_PAGE_SIZE && (
            <nav className="pager" aria-label="기획 페이지">
              <button disabled={curPage === 1} onClick={() => setPage(curPage - 1)}>‹</button>
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <button key={n} className={n === curPage ? 'on' : ''} aria-current={n === curPage ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>
              ))}
              <button disabled={curPage === pages} onClick={() => setPage(curPage + 1)}>›</button>
              <span className="meta">{data.plans.length}개 중 {(curPage - 1) * PLAN_PAGE_SIZE + 1}–{Math.min(curPage * PLAN_PAGE_SIZE, data.plans.length)}</span>
            </nav>
          )}
        </div>
      )}

      {tab === 'analysis' && (
        <AnalysisView analyses={data.analyses} editId={analysisId} setEditId={setAnalysisId} onEdit={editAnalysis} onDelete={delAnalysis} onAdd={addAnalysis} />
      )}

      {tab === 'plan' && plan && <PlanDetail plan={plan} suggestions={suggestions} onBack={() => setPlanId(null)} onEdit={(patch) => editPlan(plan.id, patch)} onDelete={() => delPlan(plan.id)} />}
    </div>
  );
}

function ImagePicker({ image, onChange }: { image: string; onChange: (img: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const load = async (f?: File) => {
    if (!f) return;
    setErr(null);
    try { onChange(await toThumbDataUrl(f)); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    if (ref.current) ref.current.value = '';
  };
  return (
    <div className="pfield">
      <span>대표 이미지</span>
      <div className={'imgbox' + (drag ? ' drag' : '')} role="button" tabIndex={0} title="클릭하거나 이미지를 끌어다 놓으세요"
        onClick={() => ref.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ref.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); load(e.dataTransfer.files[0]); }}>
        {image ? <img src={image} alt="대표 이미지" /> : <span className="imgph">🖼️<br />이미지 선택<br /><small>또는 끌어다 놓기</small></span>}
      </div>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => load(e.target.files?.[0])} />
      <div className="imgbtns">
        <button type="button" onClick={() => ref.current?.click()}>{image ? '이미지 바꾸기' : '이미지 선택'}</button>
        {image && <button type="button" className="danger" onClick={() => onChange('')}>삭제</button>}
      </div>
      {err && <div className="alert error" style={{ margin: 0 }}>{err}</div>}
    </div>
  );
}

function PlanDetail({ plan, suggestions, onBack, onEdit, onDelete }: { plan: Plan; suggestions: { label: string; count: number }[]; onBack: () => void; onEdit: (p: Partial<Plan>) => void; onDelete: () => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const used = new Set(plan.items.map((it) => normKeyword(it.text)).filter(Boolean));
  const firstEmpty = plan.items.findIndex((it) => it.text.trim() === '');
  const useSuggestion = (label: string) => {
    if (firstEmpty < 0) return;
    onEdit({ items: plan.items.map((it, k) => (k === firstEmpty ? { ...it, text: label } : it)) });
    const next = plan.items.findIndex((it, k) => k > firstEmpty && it.text.trim() === '');
    inputs.current[next >= 0 ? next : firstEmpty]?.focus();
  };
  const d = doneCount(plan), pc = percent(d);
  const setItem = (i: number, patch: Partial<Plan['items'][number]>) =>
    onEdit({ items: plan.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) });
  const field = (key: 'name' | 'character' | 'personality' | 'concept' | 'memo', label: string, ph: string, area = false) => (
    <label className="pfield">
      <span>{label}</span>
      {area
        ? <textarea rows={3} placeholder={ph} value={plan[key]} onChange={(e) => onEdit({ [key]: e.target.value })} />
        : <input placeholder={ph} value={plan[key]} onChange={(e) => onEdit({ [key]: e.target.value })} />}
    </label>
  );

  return (
    <div className="plandetail">
      <div className="planinfo">
        <div className="infohead">
          <button onClick={onBack}>← 목록</button>
          <button className="danger" onClick={onDelete}>기획 삭제</button>
        </div>
        <ImagePicker image={plan.image} onChange={(image) => onEdit({ image })} />
        {field('name', '임시 이름', '아직 확정 전이어도 괜찮아요')}
        <div className="pfield">
          <span>이모티콘 타입 <em className="hintem">여러 개 선택 가능</em></span>
          <div className="typechips" role="group" aria-label="이모티콘 타입">
            {PLAN_TYPES.map((t) => {
              const on = plan.types.includes(t.id);
              return (
                <button key={t.id} type="button" className={'typechip' + (on ? ' on' : '')} aria-pressed={on}
                  onClick={() => onEdit({ types: on ? plan.types.filter((x) => x !== t.id) : PLAN_TYPES.map((x) => x.id).filter((id) => id === t.id || plan.types.includes(id)) })}>
                  {on ? '✓ ' : ''}{t.label}
                </button>
              );
            })}
          </div>
        </div>
        {field('character', '캐릭터 / 소재', '예: 졸린 고양이')}
        {field('personality', '성격', '캐릭터의 성격이나 특징', true)}
        {field('concept', '콘셉트', '어떤 상황에서 쓰는 이모티콘인지', true)}
        {field('memo', '추가 메모', '기타 떠오르는 아이디어', true)}
        <div className="dates">작성 {fmt(plan.createdAt)} · 수정 {fmt(plan.updatedAt)}</div>
      </div>

      <div className="checklist">
        <div className="progress">
          <div className="progtext"><b>{pc}%</b><span>{CHECKLIST_SIZE}개 중 {d}개 완료</span><span className="meta">텍스트 작성 {textCount(plan)}/{CHECKLIST_SIZE}</span></div>
          <div className="pbar big"><i style={{ width: pc + '%' }} /></div>
          <div className="modes filters">
            {([['all', '전체'], ['todo', '미완료'], ['done', '완료']] as const).map(([k, l]) => (
              <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="suggest">
          <div className="suggesthead"><b>💡 추천 키워드</b><span className="meta">이모티콘 분석에서 많이 쓰인 TOP {SUGGEST_COUNT} · 누르면 빈 칸에 들어가요</span></div>
          {suggestions.length === 0
            ? <div className="meta">‘이모티콘 분석’ 탭에 다른 이모티콘의 키워드를 입력하면 여기에 추천 키워드가 나와요.</div>
            : <div className="suggestchips">
              {suggestions.map((sg) => {
                const isUsed = used.has(normKeyword(sg.label));
                return (
                  <button key={sg.label} type="button" className={'sgchip' + (isUsed ? ' used' : '')} disabled={isUsed || firstEmpty < 0}
                    title={isUsed ? '이미 체크리스트에 있어요' : undefined} onClick={() => useSuggestion(sg.label)}>
                    {isUsed ? '✓ ' : ''}{sg.label} <small>{sg.count}</small>
                  </button>
                );
              })}
            </div>}
          {suggestions.length > 0 && firstEmpty < 0 && <div className="meta">32칸이 모두 채워져서 더 넣을 수 없어요.</div>}
        </div>
        <ol className="items">
          {plan.items.map((it, i) => {
            if (filter === 'todo' && it.done) return null;
            if (filter === 'done' && !it.done) return null;
            return (
              <li key={i} className={it.done ? 'done' : ''}>
                <label className="chk" title={it.done ? '완료 해제' : '완료로 표시'}>
                  <input type="checkbox" checked={it.done} onChange={(e) => setItem(i, { done: e.target.checked })} />
                  <span className="no">{i + 1}</span>
                </label>
                <input
                  ref={(el) => { inputs.current[i] = el; }} className="itext" placeholder="이모티콘에 들어갈 텍스트" value={it.text}
                  onChange={(e) => setItem(i, { text: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) inputs.current[i + 1]?.focus(); }}
                />
              </li>
            );
          })}
          {filter !== 'all' && plan.items.every((it) => (filter === 'done') !== it.done) && <li className="none">{filter === 'done' ? '완료한 항목이 없어요.' : '모두 완료했어요! 🎉'}</li>}
        </ol>
      </div>
    </div>
  );
}
