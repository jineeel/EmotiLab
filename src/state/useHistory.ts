import { useCallback, useRef, useState } from 'react';

const LIMIT = 100;
const COALESCE_MS = 800;

/** undo/redo 이력. 같은 key의 연속 변경(슬라이더 드래그 등)은 하나로 합친다. */
export function useHistory<T>(initial: T) {
  const [h, setH] = useState({ past: [] as T[], present: initial, future: [] as T[] });
  const last = useRef<{ key: string; t: number } | null>(null);

  const commit = useCallback((next: T | ((p: T) => T), key?: string) => {
    const now = Date.now();
    const merge = !!key && last.current?.key === key && now - last.current.t < COALESCE_MS;
    last.current = key ? { key, t: now } : null;
    setH((s) => {
      const n = typeof next === 'function' ? (next as (p: T) => T)(s.present) : next;
      if (n === s.present) return s;
      return { past: merge ? s.past : [...s.past.slice(-(LIMIT - 1)), s.present], present: n, future: [] };
    });
  }, []);
  const undo = useCallback(() => {
    last.current = null;
    setH((s) => s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s);
  }, []);
  const redo = useCallback(() => {
    last.current = null;
    setH((s) => s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s);
  }, []);
  const reset = useCallback((v: T) => { last.current = null; setH({ past: [], present: v, future: [] }); }, []);

  return { value: h.present, commit, undo, redo, reset, canUndo: h.past.length > 0, canRedo: h.future.length > 0 };
}
