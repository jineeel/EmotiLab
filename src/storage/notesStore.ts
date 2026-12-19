// 작업 노트 저장소. 텍스트뿐이라 localStorage 에 JSON 한 덩어리로 저장한다.
// 기존 IndexedDB(projects)와 분리되어 있어 PSD 편집 설정에 영향을 주지 않는다.
export const CHECKLIST_SIZE = 32;
const KEY = 'emotilab.notes.v1';

export interface Memo { id: string; title: string; body: string; createdAt: number; updatedAt: number }
export interface CheckItem { text: string; done: boolean }
// 이모티콘 타입 (컷팅 프리셋의 규격과 같은 구분). '' 은 미정.
export const PLAN_TYPES = [
  { id: 'kakao-still', label: '카카오톡 멈춰있는', short: '카카오 멈춤' },
  { id: 'kakao-anim', label: '카카오톡 움직이는', short: '카카오 움직임' },
  { id: 'mini-still', label: '카카오톡 미니 멈춰있는', short: '미니 멈춤' },
  { id: 'mini-anim', label: '카카오톡 미니 움직이는', short: '미니 움직임' },
  { id: 'ogq', label: 'OGQ 스티커', short: 'OGQ' },
  { id: 'etc', label: '기타', short: '기타' },
] as const;
export const planTypeOf = (id: string) => PLAN_TYPES.find((t) => t.id === id) ?? null;

// 예전 저장본의 단일 값(type: 문자열)도 받아서 배열로 바꾼다. 중복·알 수 없는 값은 버린다.
function sanitizeTypes(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];
  const ids = new Set<string>();
  for (const x of list) if (typeof x === 'string' && planTypeOf(x)) ids.add(x);
  return PLAN_TYPES.map((t) => t.id).filter((id) => ids.has(id)); // 항상 정해진 순서로
}

export interface Plan {
  id: string;
  name: string; // 임시 이름
  image: string; // 대표 이미지 (data URL, 없으면 '')
  types: string[]; // 이모티콘 타입 여러 개 (PLAN_TYPES 의 id, 미정이면 빈 배열)
  character: string; // 캐릭터 / 소재
  personality: string; // 성격
  concept: string; // 콘셉트
  memo: string; // 추가 메모
  items: CheckItem[]; // 항상 32개
  createdAt: number;
  updatedAt: number;
}
// 다른 사람의 이모티콘 한 세트를 분석하기 위한 키워드 목록
export interface AnalysisEntry { keyword: string; noText: boolean } // noText: 글자 없이 표정/동작만으로 표현
export interface Analysis {
  id: string;
  name: string; // 분석 대상 이모티콘 이름
  size: number; // 24 또는 32
  entries: AnalysisEntry[]; // 항상 size 개
  createdAt: number;
  updatedAt: number;
}
export interface NotesData { memos: Memo[]; plans: Plan[]; analyses: Analysis[] }
export const ANALYSIS_SIZES = [24, 32] as const;
export const emptyEntries = (n: number): AnalysisEntry[] => Array.from({ length: n }, () => ({ keyword: '', noText: false }));
/** 키워드 비교용 정규화: 공백 정리 + 소문자 */
export const normKeyword = (k: string) => k.trim().replace(/\s+/g, ' ').toLowerCase();

export const emptyItems = (): CheckItem[] => Array.from({ length: CHECKLIST_SIZE }, () => ({ text: '', done: false }));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// 저장된 값이 일부 깨져 있어도 앱이 멈추지 않도록 항목별로 걸러낸다.
function sanitize(raw: unknown): NotesData {
  const out: NotesData = { memos: [], plans: [], analyses: [] };
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as { memos?: unknown; plans?: unknown; analyses?: unknown };
  const now = Date.now();
  if (Array.isArray(r.memos)) for (const m of r.memos) {
    if (!m || typeof m !== 'object') continue;
    const o = m as Record<string, unknown>;
    out.memos.push({ id: str(o.id) || newId(), title: str(o.title), body: str(o.body), createdAt: num(o.createdAt, now), updatedAt: num(o.updatedAt, now) });
  }
  if (Array.isArray(r.plans)) for (const p of r.plans) {
    if (!p || typeof p !== 'object') continue;
    const o = p as Record<string, unknown>;
    const items = emptyItems();
    if (Array.isArray(o.items)) o.items.slice(0, CHECKLIST_SIZE).forEach((it, i) => {
      if (it && typeof it === 'object') items[i] = { text: str((it as Record<string, unknown>).text), done: (it as Record<string, unknown>).done === true };
    });
    out.plans.push({
      id: str(o.id) || newId(), name: str(o.name), types: sanitizeTypes(o.types ?? o.type), image: typeof o.image === 'string' && o.image.startsWith('data:image/') ? o.image : '', character: str(o.character), personality: str(o.personality),
      concept: str(o.concept), memo: str(o.memo), items, createdAt: num(o.createdAt, now), updatedAt: num(o.updatedAt, now),
    });
  }
  if (Array.isArray(r.analyses)) for (const a of r.analyses) {
    if (!a || typeof a !== 'object') continue;
    const o = a as Record<string, unknown>;
    const size = o.size === 24 ? 24 : 32;
    const entries = emptyEntries(size);
    if (Array.isArray(o.entries)) o.entries.slice(0, size).forEach((e, i) => {
      if (e && typeof e === 'object') entries[i] = { keyword: str((e as Record<string, unknown>).keyword), noText: (e as Record<string, unknown>).noText === true };
    });
    out.analyses.push({ id: str(o.id) || newId(), name: str(o.name), size, entries, createdAt: num(o.createdAt, now), updatedAt: num(o.updatedAt, now) });
  }
  return out;
}

export function loadNotes(): NotesData {
  try {
    const s = localStorage.getItem(KEY);
    return s ? sanitize(JSON.parse(s)) : { memos: [], plans: [], analyses: [] };
  } catch { return { memos: [], plans: [], analyses: [] }; }
}

/** 실패하면 오류 메시지를, 성공하면 null 을 돌려준다. */
export function saveNotes(data: NotesData): string | null {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return null; }
  catch (e) { return e instanceof Error ? e.message : String(e); }
}

export const doneCount = (p: Plan) => p.items.filter((i) => i.done).length;
export const textCount = (p: Plan) => p.items.filter((i) => i.text.trim() !== '').length;
export const percent = (n: number) => Number(((n / CHECKLIST_SIZE) * 100).toFixed(1));
