import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PRESETS } from '../core/cutting/presets';
import { prepareOutputs, saveOne, saveZip, type Prepared } from '../core/cutting/export';
import type { CutSource, OutputSettings, Rect } from '../core/cutting/types';
import { useHistory } from '../state/useHistory';
import CutPanel from './cutting/CutPanel';
import FitDialog from './cutting/FitDialog';
import RegionCanvas from './cutting/RegionCanvas';
import Thumb from './cutting/Thumb';

const MAX_MEGAPIXELS = 250;

async function loadPng(file: File): Promise<CutSource> {
  if (file.type && file.type !== 'image/png') throw new Error('PNG 파일만 열 수 있습니다.');
  // 색/알파 변환 없이 원본 해상도 그대로 디코딩한다
  const bmp = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if ((bmp.width * bmp.height) / 1e6 > MAX_MEGAPIXELS) { bmp.close(); throw new Error('이미지가 너무 큽니다.'); }
  return { name: file.name, width: bmp.width, height: bmp.height, image: bmp };
}

export default function CuttingView() {
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const preset = PRESETS.find((p) => p.id === presetId)!;
  const [source, setSource] = useState<CutSource | null>(null);
  // 영역 좌표와 출력 설정을 한 이력으로 관리 → Ctrl/⌘+Z 로 되돌리기
  const fresh = (p: typeof preset) => ({ regions: p.regions.map((r) => ({ ...r })), out: { ...p.output } as OutputSettings });
  const hist = useHistory(fresh(preset));
  const { regions, out } = hist.value;
  const setOut = useCallback((o: OutputSettings) => hist.commit((s) => ({ ...s, out: o }), 'out'), [hist.commit]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selected, setSelected] = useState(0);
  const [live, setLive] = useState<{ i: number; r: Rect } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ list: Prepared[]; zip: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const changePreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    setPresetId(id); hist.reset(fresh(p)); setSelected(0);
  };

  const onFile = async (file?: File) => {
    if (!file) return;
    setError(null); setBusy('PNG를 읽는 중…');
    try {
      const s = await loadPng(file);
      setSource((old) => { if (old?.image instanceof ImageBitmap) old.image.close(); return s; });
    } catch (e) { setError(`이미지를 열지 못했습니다: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(null); if (fileRef.current) fileRef.current.value = ''; }
  };

  const commit = useCallback((i: number, r: Rect, key?: string) => hist.commit((s) => ({ ...s, regions: s.regions.map((x, k) => (k === i ? r : x)) }), key), [hist.commit]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLive = useCallback((i: number, r: Rect | null) => setLive(r ? { i, r } : null), []);
  const eff = (i: number) => (live && live.i === i ? live.r : regions[i]);

  const sizeMismatch = source && (source.width !== preset.reference.width || source.height !== preset.reference.height);
  const summary = useMemo(() => `${regions.length}개 · ${out.width}×${out.height}px · 투명 PNG`, [regions.length, out.width, out.height]);

  // 저장: 먼저 파일별 용량(프리셋의 최대 용량 이하)을 확인한다. 색을 줄여야 하는 파일이 있으면 저장 전에 미리보기 창을 띄운다.
  const run = async (label: string, fn: () => Promise<void>) => {
    setError(null); setBusy(label);
    try { await fn(); } catch (e) { setError(`저장 중 오류: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(null); }
  };
  const finish = async (list: Prepared[], zip: boolean) => { if (zip) await saveZip(list, out.prefix); else saveOne(list[0]); };
  const startSave = (zip: boolean) => run('용량 확인 중…', async () => {
    const idx = zip ? regions.map((_, i) => i) : [selected];
    const list = await prepareOutputs(source!, regions, out, idx, preset.maxBytes, (d, t) => setBusy(`용량 확인 중… ${d}/${t}`));
    if (list.some((p) => p.fit.reduced)) setPending({ list, zip }); else await finish(list, zip);
  });
  const confirmSave = () => { const p = pending!; setPending(null); run('저장 중…', () => finish(p.list, p.zip)); };

  // Ctrl/⌘+Z 실행 취소, Shift+Ctrl/⌘+Z 또는 Ctrl+Y 다시 실행 (파일명 같은 텍스트 입력 중에는 입력창 기본 동작)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')) return;
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); hist.undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); hist.redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hist.undo, hist.redo]);

  return (
    <div className="cutting">
      <div className="cutbar">
        <button onClick={() => fileRef.current?.click()} disabled={!!busy}>PNG 열기</button>
        <input ref={fileRef} type="file" accept="image/png" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        <select value={presetId} onChange={(e) => changePreset(e.target.value)}>
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button onClick={hist.undo} disabled={!hist.canUndo} title="실행 취소 (Ctrl/⌘+Z)">↶ 실행 취소</button>
        <button onClick={hist.redo} disabled={!hist.canRedo} title="다시 실행 (Shift+Ctrl/⌘+Z)">↷ 다시 실행</button>
        {source && <span className="meta">{source.name} · {source.width}×{source.height}px</span>}
        <span className="spacer" />
        <span className="meta">{summary}</span>
        <button disabled={!source || !!busy} onClick={() => startSave(true)}>ZIP으로 전체 저장</button>
        <button disabled={!source || !!busy} onClick={() => startSave(false)}>{selected + 1}번 PNG 저장</button>
      </div>

      <div className="cutmain">
        {source ? (
          <RegionCanvas source={source} regions={regions} selected={selected} onSelect={setSelected} onChange={commit} onLive={onLive} />
        ) : (
          <div className="empty">{busy ?? '컷팅할 PNG 파일을 열어주세요'}</div>
        )}
        {busy && source && <div className="busy">{busy}</div>}
      </div>

      <aside className="cutright right">
        {error && <div className="alert error">{error}</div>}
        {sizeMismatch && <div className="alert warn">이미지 크기가 프리셋 기준({preset.reference.width}×{preset.reference.height})과 다릅니다. 영역 위치가 맞지 않을 수 있어 직접 조정이 필요합니다.</div>}
        {source && (
          <CutPanel
            source={source} index={selected} rect={eff(selected)} committed={regions[selected]} out={out}
            onRect={(r) => commit(selected, r, `r${selected}`)}
            onResetOne={() => commit(selected, { ...preset.regions[selected] })}
            onResetAll={() => hist.commit((s) => ({ ...s, regions: preset.regions.map((r) => ({ ...r })) }))}
            onOut={setOut}
          />
        )}
      </aside>

      {pending && <FitDialog list={pending.list} limit={preset.maxBytes} onConfirm={confirmSave} onCancel={() => setPending(null)} />}

      <div className="cutthumbs">
        {source
          ? regions.map((_, i) => <Thumb key={i} index={i} source={source} rect={eff(i)} out={out} selected={i === selected} onClick={setSelected} />)
          : <span className="meta" style={{ padding: 12 }}>PNG를 열면 컷팅 미리보기가 여기에 표시됩니다.</span>}
      </div>
    </div>
  );
}
