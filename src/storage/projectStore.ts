import { sanitizeStroke, type StrokeSettings } from '../core/effects/types';
import { isHex, type Edit } from '../state/edit';

// 원본 PSD는 저장하지 않는다. PSD 식별 키 → 레이어별 효과 설정만 보관한다.
const DB_NAME = 'emotilab';
const STORE = 'projects';

export interface ProjectRecord {
  key: string;
  fileName: string;
  fileSize: number;
  lastModified: number;
  strokes: Record<string, StrokeSettings>; // 레이어 id → 설정
  clip?: Record<string, boolean>; // 레이어 id → 클리핑 여부 (예전 저장본에는 없음)
  bg?: string | null; // 배경색
  updatedAt: number;
}

export const projectKey = (f: File) => `${f.name}|${f.size}`;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('이 브라우저는 IndexedDB를 지원하지 않습니다.'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB를 열 수 없습니다.'));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error('저장소 오류'));
      tx.onabort = () => reject(tx.error ?? new Error('저장소 작업이 취소되었습니다.'));
    });
  } finally { db.close(); }
}

export async function loadProject(file: File): Promise<Edit | null> {
  const rec = await run<ProjectRecord | undefined>('readonly', (s) => s.get(projectKey(file)));
  if (!rec || typeof rec.strokes !== 'object' || !rec.strokes) return null;
  const strokes: Record<string, StrokeSettings> = {};
  for (const [id, v] of Object.entries(rec.strokes)) { const s = sanitizeStroke(v); if (s) strokes[id] = s; }
  const clip: Record<string, boolean> = {};
  if (rec.clip && typeof rec.clip === 'object') for (const [id, v] of Object.entries(rec.clip)) if (typeof v === 'boolean') clip[id] = v;
  return { strokes, clip, bg: isHex(rec.bg) ? rec.bg.toLowerCase() : null };
}

export async function saveProject(file: File, edit: Edit): Promise<void> {
  const rec: ProjectRecord = {
    key: projectKey(file), fileName: file.name, fileSize: file.size, lastModified: file.lastModified,
    strokes: edit.strokes, clip: edit.clip, bg: edit.bg, updatedAt: Date.now(),
  };
  await run('readwrite', (s) => s.put(rec));
}
