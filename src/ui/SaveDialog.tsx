import type { PsdDocument } from '../core/psd/types';

interface Props {
  doc: PsdDocument;
  strokeCount: number;
  busy: string | null;
  error: string | null;
  note: string | null; // 설정 저장 결과
  onPsd: () => void;
  onPng: () => void;
  onSettings: () => void;
  onClose: () => void;
}

export default function SaveDialog({ doc, strokeCount, busy, error, note, onPsd, onPng, onSettings, onClose }: Props) {
  const base = doc.fileName.replace(/\.psd$/i, '');
  const lossy = doc.warnings.some((w) => w.includes('미지원'));
  return (
    <div className="modal" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="dialog">
        <h2>저장 형식 선택</h2>
        <p className="hint">원본 PSD는 변경되지 않고, 항상 새 파일로 저장됩니다. 외곽선 적용 레이어: {strokeCount}개</p>
        <button className="choice" disabled={!!busy} onClick={onPng}>
          <strong>PNG 이미지 (.png)</strong>
          <span>지금 화면에 보이는 모습 그대로 합성한 투명 PNG · {doc.width}×{doc.height}px<br />컷팅 모드에서 바로 열 수 있습니다 · <code>{base}.png</code></span>
        </button>
        <button className="choice" disabled={!!busy} onClick={onPsd}>
          <strong>PSD 파일 (.psd)</strong>
          <span>레이어를 유지하고 외곽선을 “이름 획” 레이어로 추가한 새 PSD · <code>{base}_edited.psd</code>
            {lossy && <><br />⚠ 마스크·텍스트·스마트 오브젝트·기존 레이어 스타일은 담기지 않고 픽셀로만 저장됩니다.</>}</span>
        </button>
        <button className="choice" disabled={!!busy} onClick={onSettings}>
          <strong>외곽선 설정만 저장</strong>
          <span>이 브라우저에 설정만 저장합니다. 같은 PSD를 다시 열면 복원됩니다. (자동 저장도 동작 중)</span>
        </button>
        {busy && <div className="alert warn">{busy}</div>}
        {error && <div className="alert error">{error}</div>}
        {note && !busy && !error && <div className="alert ok">{note}</div>}
        <div className="line" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onClose} disabled={!!busy}>닫기</button>
        </div>
      </div>
    </div>
  );
}
