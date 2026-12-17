import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** 확대/이동 상태와 '화면에 맞추기'. 콘텐츠(w×h)가 바뀌면 다시 맞춘다. */
export function useView(contentW: number, contentH: number) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ scale: 0.1, x: 0, y: 0 });
  const measured = useRef(false);
  const pending = useRef(true);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const upd = () => { measured.current = true; setSize({ w: el.clientWidth, h: el.clientHeight }); };
    const ro = new ResizeObserver(upd);
    ro.observe(el); upd();
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const w = wrap.current?.clientWidth || size.w, h = wrap.current?.clientHeight || size.h;
    const s = Math.min((w - 40) / contentW, (h - 40) / contentH);
    setView({ scale: s, x: (w - contentW * s) / 2, y: (h - contentH * s) / 2 });
  }, [contentW, contentH, size.w, size.h]);

  useEffect(() => { pending.current = true; if (measured.current) { fit(); pending.current = false; } }, [contentW, contentH]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pending.current && size.w > 50 && size.h > 50) { fit(); pending.current = false; } }, [size]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomAt = useCallback((f: number, cx: number, cy: number) => setView((v) => {
    const ns = Math.min(64, Math.max(0.02, v.scale * f)), k = ns / v.scale;
    return { scale: ns, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
  }), []);

  return { wrap, size, view, setView, fit, zoomAt };
}
