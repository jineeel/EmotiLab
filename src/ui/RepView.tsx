import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fitPng } from '../core/cutting/fit';
import type { Prepared } from '../core/cutting/export';
import { toPng } from '../core/cutting/render';
import type { CutSource, Rect } from '../core/cutting/types';
import { download } from '../core/io/download';
import { loadPng } from '../core/io/loadPng';
import { REP_PRESETS } from '../core/rep/presets';
import { initialCrop, makeWork, renderFromSource, resizeCanvas } from '../core/rep/render';
import CropCanvas from './rep/CropCanvas';
import EraseCanvas, { type EraseHandle, type EraseState, type Tool } from './rep/EraseCanvas';
import FitDialog from './cutting/FitDialog';

const kb = (n: number) => `${(n / 1000).toFixed(1)}KB`;
const GROUPS = ['카카오톡', 'OGQ'] as const;

/** 대표 이미지 만들기: PNG 등록 → 자르기(목표 비율 고정) → 지우개 → 규격 크기 PNG 저장. */
export default function RepView() {
  const [presetId, setPresetId] = useState(REP_PRESETS[0].id);
  const preset = REP_PRESETS.find((p) => p.id === presetId)!;
  const ratio = preset.height / preset.width;
  const [source, setSource] = useState<CutSource | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [stage, setStage] = useState<'crop' | 'erase'>('crop');
  const [work, setWork] = useState<{ orig: HTMLCanvasElement; work: HTMLCanvasElement; rect: Rect } | null>(null);
  const [tool, setTool] = useState<Tool>('erase');
  const [brush, setBrush] = useState(40);
  const [hardness, setHardness] = useState(80);
  const [bg, setBg] = useState<string | null>(null);
  const [es, setEs] = useState<EraseState>({ canUndo: false, canRedo: false });
  const [version, setVersion] = useState(0); // 지우개 결과가 바뀔 때마다 증가
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Prepared[] | null>(null);
  const [est, setEst] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const eraser = useRef<EraseHandle>(null);
  const prev = useRef<HTMLCanvasElement>(null);
  const prevZoom = useRef<HTMLCanvasElement>(null);

  const reset = (p = preset, s = source) => { setWork(null); setEdited(false); setStage('crop'); setRect(s ? initialCrop(s, p.width, p.height) : null); };
  const changePreset = (id: string) => {
    const p = REP_PRESETS.find((x) => x.id === id)!;
    if (work && edited && !window.confirm('규격을 바꾸면 자르기 영역과 지우개 작업이 초기화됩니다. 계속할까요?')) return;
    setPresetId(id); reset(p);
  };
  const onFile = async (file?: File) => {
    if (!file) return;
    setError(null); setBusy('PNG를 읽는 중…');
    try {
      const s = await loadPng(file);
      setSource((old) => { if (old?.image instanceof ImageBitmap) old.image.close(); return s; });
      reset(preset, s);
    } catch (e) { setError(`이미지를 열지 못했습니다: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(null); if (fileRef.current) fileRef.current.value = ''; }
  };

  const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  const goErase = () => {
    if (!source || !rect) return;
    setError(null);
    try {
      if (!work || !sameRect(work.rect, rect)) {
        const w = makeWork(source, rect);
        setWork({ ...w, rect: { ...rect } }); setEdited(false); setVersion((v) => v + 1);
        setBrush(Math.max(2, Math.round(Math.min(w.work.width, w.work.height) / 12)));
      }
      setStage('erase');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const onEdited = useCallback(() => { setEdited(true); setVersion((v) => v + 1); }, []);

  // 최종 결과 캔버스(규격 크기). 지우개를 쓰지 않았으면 원본에서 바로 한 번만 축소한다.
  const finalCanvas = useCallback((): HTMLCanvasElement => {
    if (work && edited && sameRect(work.rect, rect!)) return resizeCanvas(work.work, preset.width, preset.height);
    return renderFromSource(source!, rect!, preset.width, preset.height);
  }, [work, edited, rect, source, preset.width, preset.height]); // eslint-disable-line react-hooks/exhaustive-deps

  // 오른쪽 미리보기(실제 크기 + 확대) 와 예상 용량
  useEffect(() => {
    if (!source || !rect) return;
    const t = setTimeout(async () => {
      try {
        const c = finalCanvas();
        for (const [el, k] of [[prev.current, 1], [prevZoom.current, Math.max(1, Math.floor(240 / preset.width))]] as const) {
          if (!el) continue;
          el.width = c.width * k; el.height = c.height * k;
          const x = el.getContext('2d')!; x.imageSmoothingEnabled = false; x.clearRect(0, 0, el.width, el.height); x.drawImage(c, 0, 0, el.width, el.height);
        }
        setEst((await toPng(c)).size); setError((e) => (e && e.startsWith('미리보기') ? null : e));
      } catch (e) { setError(`미리보기를 만들지 못했습니다: ${e instanceof Error ? e.message : String(e)}`.replace(/^/, '')); }
    }, 150);
    return () => clearTimeout(t);
  }, [source, rect?.x, rect?.y, rect?.w, rect?.h, version, edited, preset.width, preset.height]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!source || !rect) return;
    setError(null); setBusy('저장 준비 중…');
    try {
      await new Promise((r) => setTimeout(r, 20));
      const fit = await fitPng(finalCanvas(), preset.maxBytes ?? Infinity);
      const item: Prepared = { index: 0, name: preset.fileName, fit };
      if (fit.reduced) setPending([item]); else download(fit.blob, item.name);
    } catch (e) { setError(`저장 중 오류: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(null); }
  };
  const confirmSave = () => { const p = pending![0]; setPending(null); download(p.fit.blob, p.name); };

  // Ctrl/⌘+Z : 지우개 단계에서 실행 취소 / Shift+Ctrl/⌘+Z, Ctrl+Y : 다시 실행
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')) return;
      if (stage !== 'erase' || !(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); eraser.current?.undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); eraser.current?.redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage]);

  const overLimit = preset.maxBytes != null && est != null && est > preset.maxBytes;
  const maxBrush = work ? Math.max(4, Math.round(Math.max(work.work.width, work.work.height) / 2)) : 100;
  const info = useMemo(() => `${preset.group} · ${preset.name} · ${preset.width}×${preset.height}px · ${preset.maxBytes ? `최대 ${kb(preset.maxBytes)}` : '용량 제한 없음'}`, [preset]);

  return (
    <div className="rep">
      <div className="cutbar">
        <button onClick={() => fileRef.current?.click()} disabled={!!busy}>PNG 열기</button>
        <input ref={fileRef} type="file" accept="image/png" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        <select value={presetId} onChange={(e) => changePreset(e.target.value)}>
          {GROUPS.map((g) => (
            <optgroup key={g} label={g}>
              {REP_PRESETS.filter((p) => p.group === g).map((p) => <option key={p.id} value={p.id}>{g} - {p.name} ({p.width}×{p.height})</option>)}
            </optgroup>
          ))}
        </select>
        <div className="modes">
          <button className={stage === 'crop' ? 'on' : ''} onClick={() => setStage('crop')} disabled={!source}>① 자르기</button>
          <button className={stage === 'erase' ? 'on' : ''} onClick={goErase} disabled={!source}>② 지우개</button>
        </div>
        {stage === 'erase' && <>
          <button onClick={() => eraser.current?.undo()} disabled={!es.canUndo} title="실행 취소 (Ctrl/⌘+Z)">↶ 실행 취소</button>
          <button onClick={() => eraser.current?.redo()} disabled={!es.canRedo} title="다시 실행 (Shift+Ctrl/⌘+Z)">↷ 다시 실행</button>
        </>}
        {source && <span className="meta">{source.name} · {source.width}×{source.height}px</span>}
        <span className="spacer" />
        <span className="meta">{info}</span>
        <button className="primary" disabled={!source || !!busy} onClick={save}>PNG 저장</button>
      </div>

      <div className="cutmain">
        {source && rect && stage === 'crop' && <CropCanvas source={source} ratio={ratio} rect={rect} onChange={setRect} />}
        {work && stage === 'erase' && (
          <EraseCanvas ref={eraser} orig={work.orig} work={work.work} tool={tool} size={brush} hardness={hardness} bg={bg} onEdited={onEdited} onState={setEs} />
        )}
        {!source && <div className="empty">{busy ?? '대표 이미지로 만들 PNG 파일을 열어주세요'}</div>}
        {busy && source && <div className="busy">{busy}</div>}
      </div>

      <aside className="cutright right">
        {error && <div className="alert error">{error}</div>}
        {source && rect && stage === 'crop' && (
          <section className="stroke">
            <h3>① 자르기</h3>
            <p className="hint">노란 박스를 드래그해 위치를, 모서리를 드래그해 크기를 정하세요. 비율은 {preset.width}:{preset.height}로 고정됩니다. 박스가 이미지 밖으로 나가면 밖은 투명으로 채워집니다.</p>
            <div className="meta" style={{ margin: '6px 10px' }}>X {rect.x} · Y {rect.y} · {rect.w}×{rect.h}px → {preset.width}×{preset.height}px</div>
            <div className="line"><button onClick={() => setRect(initialCrop(source, preset.width, preset.height))}>영역 초기화</button><button className="primary" onClick={goErase}>다음: 지우개 →</button></div>
            {rect.w < preset.width && <div className="alert warn">선택 영역({rect.w}px)이 출력 크기({preset.width}px)보다 작아 확대됩니다. 화질이 떨어질 수 있습니다.</div>}
            {work && edited && !sameRect(work.rect, rect) && <div className="alert warn">자르기 영역을 바꿨습니다. 지우개 단계로 가면 이전 지우개 작업은 초기화됩니다.</div>}
          </section>
        )}
        {work && stage === 'erase' && (
          <section className="stroke">
            <h3>② 지우개</h3>
            <div className="line">
              {([['erase', '지우개'], ['restore', '되살리기'], ['move', '이동(Space)']] as [Tool, string][]).map(([v, t]) => (
                <label key={v}><input type="radio" name="tool" checked={tool === v} onChange={() => setTool(v)} /> {t}</label>
              ))}
            </div>
            <div className="line"><span className="lbl">크기</span>
              <input type="range" min={1} max={maxBrush} value={Math.min(brush, maxBrush)} onChange={(e) => setBrush(+e.target.value)} />
              <input type="number" min={1} max={maxBrush} value={brush} onChange={(e) => setBrush(Math.min(maxBrush, Math.max(1, Math.round(+e.target.value) || 1)))} /> px</div>
            <div className="line"><span className="lbl">경도</span>
              <input type="range" min={0} max={100} value={hardness} onChange={(e) => setHardness(+e.target.value)} />
              <input type="number" min={0} max={100} value={hardness} onChange={(e) => setHardness(Math.min(100, Math.max(0, Math.round(+e.target.value) || 0)))} /> %</div>
            <label className="line"><input type="checkbox" checked={!!bg} onChange={(e) => setBg(e.target.checked ? '#ffffff' : null)} /> 미리보기 배경색 (저장에는 반영 안 됨)
              {bg && <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} />}</label>
            <p className="hint">작업 이미지 {work.work.width}×{work.work.height}px 기준입니다. 되살리기는 자른 직후의 원본 픽셀로 되돌립니다.</p>
          </section>
        )}
        {source && rect && (
          <section className="stroke">
            <h3>결과 미리보기 — {preset.width}×{preset.height}px</h3>
            <div className="prevbox"><canvas ref={prev} title="실제 크기" /></div>
            <div className="prevbox"><canvas ref={prevZoom} title="확대" /></div>
            <div className="meta" style={{ margin: '6px 10px' }}>
              {est != null && <>PNG {kb(est)}{preset.maxBytes ? ` / 제한 ${kb(preset.maxBytes)}` : ''}</>}
            </div>
            {overLimit && <div className="alert warn">제한 용량을 넘습니다. 저장할 때 색 수를 줄여 맞추고, 줄어든 모습을 미리 보여 드립니다.</div>}
          </section>
        )}
      </aside>

      {pending && <FitDialog list={pending} limit={preset.maxBytes ?? Infinity} onConfirm={confirmSave} onCancel={() => setPending(null)} />}
    </div>
  );
}
