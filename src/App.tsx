import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHistory } from './state/useHistory';
import { loadProject, saveProject } from './storage/projectStore';
import { loadPsd, walk } from './core/psd/loadPsd';
import type { LayerNode, PsdDocument } from './core/psd/types';
import CanvasView, { type CanvasHandle } from './ui/CanvasView';
import LayerPanel from './ui/LayerPanel';
import StrokePanel from './ui/StrokePanel';
import CuttingView from './ui/CuttingView';
import SaveDialog from './ui/SaveDialog';
import { compositeDocument } from './core/export/composite';
import { buildPsdFile, estimatePsdBytes } from './core/export/psd';
import { download } from './core/io/download';
import { MAX_RECENT_COLORS, type StrokeSettings } from './core/effects/types';

const EMPTY: Record<string, StrokeSettings> = {};

export default function App() {
  const [doc, setDoc] = useState<PsdDocument | null>(null);
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  // 효과 설정: 원본 레이어와 분리된 별도 데이터 (레이어 id → 설정)
  const history = useHistory<Record<string, StrokeSettings>>({});
  const strokes = history.value;
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveBusy, setSaveBusy] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [mode, setMode] = useState<'psd' | 'cut'>('psd');
  const [file, setFile] = useState<File | null>(null);
  const baseline = useRef<Record<string, StrokeSettings> | null>(null); // 복원 직후 값: 이와 달라졌을 때만 저장
  const [saveState, setSaveState] = useState<string>('');
  const [comparing, setComparing] = useState(false); // 누르고 있는 동안 원본 표시
  const [recent, setRecent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('emotilab.recentColors') ?? '[]'); } catch { return []; }
  });
  const useColor = useCallback((hex: string) => setRecent((r) => {
    const n = [hex, ...r.filter((c) => c !== hex)].slice(0, MAX_RECENT_COLORS);
    localStorage.setItem('emotilab.recentColors', JSON.stringify(n));
    return n;
  }), []);
  const [strokeError, setStrokeError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<CanvasHandle>(null);

  const onFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      await new Promise((r) => setTimeout(r, 20)); // 로딩 표시가 먼저 그려지도록
      const d = await loadPsd(file);
      const v: Record<string, boolean> = {};
      walk(d.roots, (n) => { v[n.id] = !n.hidden; });
      let restored: Record<string, StrokeSettings> = {};
      let note = '';
      try {
        const saved = await loadProject(file);
        if (saved) {
          const ids = new Set<string>(); walk(d.roots, (n) => ids.add(n.id));
          const kept = Object.entries(saved).filter(([id]) => ids.has(id));
          restored = Object.fromEntries(kept);
          note = kept.length ? `저장된 외곽선 설정 ${kept.length}개를 복원했습니다.` : '';
          if (kept.length < Object.keys(saved).length) note += ' (현재 PSD에 없는 레이어의 설정은 제외됨)';
        }
      } catch (e) {
        note = `저장된 설정을 불러오지 못했습니다: ${e instanceof Error ? e.message : String(e)}`;
      }
      baseline.current = restored;
      setFile(file); setSaveState(note);
      setDoc(d); setVisible(v); setSelectedId(null); history.reset(restored); setStrokeError(null);
    } catch (e) {
      setError(`PSD를 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range' && (t as HTMLInputElement).type !== 'checkbox') return;
      if (mode !== 'psd' || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      if (e.shiftKey) history.redo(); else history.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history.undo, history.redo, mode]);

  const persist = useCallback(async (): Promise<boolean> => {
    if (!file) return false;
    setSaveState('저장 중…');
    try {
      await saveProject(file, strokes);
      baseline.current = strokes;
      setSaveState(`저장됨 ${new Date().toLocaleTimeString('ko-KR')}`);
      return true;
    } catch (e) {
      setSaveState(`저장 실패: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }, [file, strokes]);

  const exportAs = useCallback(async (kind: 'png' | 'psd') => {
    if (!doc) return;
    setSaveErr(null); setSaveNote(null);
    try {
      if (kind === 'psd') {
        const mb = estimatePsdBytes(doc, strokes) / 1048576;
        if (mb > 1500 && !window.confirm(`이 PSD는 약 ${Math.round(mb)}MB의 메모리가 필요해 브라우저가 멈추거나 실패할 수 있습니다. 계속할까요?`)) return;
      }
      setSaveBusy(kind === 'png' ? 'PNG 합성 중…' : 'PSD 만드는 중… (큰 파일은 시간이 걸립니다)');
      await new Promise((r) => setTimeout(r, 30)); // 안내 문구가 먼저 그려지도록
      const base = doc.fileName.replace(/\.psd$/i, '');
      if (kind === 'png') {
        const c = compositeDocument(doc, visible, strokes);
        const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG 변환에 실패했습니다.'))), 'image/png'));
        download(blob, `${base}.png`);
        setSaveNote(`${base}.png 저장을 시작했습니다. (${doc.width}×${doc.height}px)`);
      } else {
        const buf = buildPsdFile(doc, visible, strokes);
        download(new Blob([buf], { type: 'image/vnd.adobe.photoshop' }), `${base}_edited.psd`);
        setSaveNote(`${base}_edited.psd 저장을 시작했습니다. (${(buf.byteLength / 1048576).toFixed(1)}MB)`);
      }
    } catch (e) {
      setSaveErr(`저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setSaveBusy(null); }
  }, [doc, visible, strokes]);

  // 설정이 바뀌면 잠시 뒤 자동 저장 (undo/redo 포함)
  useEffect(() => {
    if (!file || baseline.current === null || strokes === baseline.current) return;
    const t = setTimeout(persist, 400);
    return () => clearTimeout(t);
  }, [strokes, file, persist]);

  const selected = useMemo(() => {
    let found: LayerNode | null = null;
    if (doc && selectedId) walk(doc.roots, (n) => { if (n.id === selectedId) found = n; });
    return found as LayerNode | null;
  }, [doc, selectedId]);

  return (
    <div className="app">
      <header className="topbar">
        <strong className="logo">EmotiLab</strong>
        <div className="modes">
          <button className={mode === 'psd' ? 'on' : ''} onClick={() => setMode('psd')}>PSD 편집</button>
          <button className={mode === 'cut' ? 'on' : ''} onClick={() => setMode('cut')}>컷팅</button>
        </div>
        {mode === 'psd' && <>
        <button onClick={() => fileRef.current?.click()} disabled={busy}>PSD 열기</button>
        <input ref={fileRef} type="file" accept=".psd" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        <button onClick={() => { setSaveErr(null); setSaveNote(null); setSaveOpen(true); }} disabled={!doc} title="PSD / PNG / 설정 저장 (원본 PSD는 변경되지 않음)">저장…</button>
        <button onClick={history.undo} disabled={!history.canUndo} title="실행 취소 (⌘Z)">↶ 실행 취소</button>
        <button onClick={history.redo} disabled={!history.canRedo} title="다시 실행 (⇧⌘Z)">↷ 다시 실행</button>
        <button
          onPointerDown={() => setComparing(true)} onPointerUp={() => setComparing(false)} onPointerLeave={() => setComparing(false)}
          disabled={!doc || Object.keys(strokes).length === 0} title="누르고 있는 동안 원본 표시"
        >{comparing ? '원본 표시 중' : '원본 비교 (누르기)'}</button>
        {saveState && <span className="meta">{saveState}</span>}
        {doc && <span className="meta">{doc.fileName} · {doc.width}×{doc.height}px</span>}
        <span className="spacer" />
        <span className="meta">{Math.round(zoom * 100)}%</span>
        </>}
      </header>
      {mode === 'cut' ? <CuttingView /> : <>
      <aside className="toolbar">
        <button title="확대" onClick={() => canvasRef.current?.zoomBy(1.25)}>＋</button>
        <button title="축소" onClick={() => canvasRef.current?.zoomBy(0.8)}>－</button>
        <button title="화면에 맞추기" onClick={() => canvasRef.current?.fit()}>⤢</button>
        <button title="100%" onClick={() => canvasRef.current?.actual()}>1:1</button>
      </aside>
      <main className="center">
        {doc ? (
          <CanvasView ref={canvasRef} doc={doc} visible={visible} selected={selected} strokes={comparing ? EMPTY : strokes} onZoom={setZoom} onStrokeError={setStrokeError} />
        ) : (
          <div className="empty">{busy ? 'PSD를 읽는 중…' : 'PSD 파일을 열어주세요'}</div>
        )}
        {busy && doc && <div className="busy">읽는 중…</div>}
      </main>
      <aside className="right">
        {error && <div className="alert error">{error}</div>}
        {doc?.warnings.map((w) => <div className="alert warn" key={w}>{w}</div>)}
        {doc && (
          <LayerPanel
            doc={doc} visible={visible} selectedId={selectedId}
            onSelect={setSelectedId}
            onToggle={(id) => setVisible((v) => ({ ...v, [id]: !v[id] }))}
          />
        )}
        <StrokePanel
          layer={selected} settings={selected ? strokes[selected.id] : undefined} error={strokeError}
          recentColors={recent} onUseColor={useColor}
          onChange={(st, field) => { setStrokeError(null); selected && history.commit((m) => ({ ...m, [selected.id]: st }), `${selected.id}:${field}`); }}
          onReset={() => { setStrokeError(null); selected && history.commit((m) => { const { [selected.id]: _, ...rest } = m; return rest; }); }}
        />
        {selected?.warnings.map((w) => <div className="alert warn" key={w}>선택 레이어: {w}</div>)}
      </aside>
      </>}
      {saveOpen && doc && (
        <SaveDialog
          doc={doc} strokeCount={Object.values(strokes).filter((v) => v.enabled).length}
          busy={saveBusy} error={saveErr} note={saveNote}
          onPng={() => exportAs('png')} onPsd={() => exportAs('psd')}
          onSettings={async () => { setSaveErr(null); setSaveNote(null); if (await persist()) setSaveNote('외곽선 설정을 저장했습니다.'); else setSaveErr('설정을 저장하지 못했습니다. (상단 표시 참고)'); }}
          onClose={() => setSaveOpen(false)}
        />
      )}
    </div>
  );
}
