import JSZip from 'jszip';
import { download } from '../io/download';
import { fileName, renderOutput, toPng } from './render';
import type { CutSource, OutputSettings, Rect } from './types';

export async function exportOne(src: CutSource, r: Rect, out: OutputSettings, index: number) {
  download(await toPng(renderOutput(src, r, out)), fileName(out.prefix, index));
}

/** 32개를 하나씩 만들어 ZIP에 넣는다(한 번에 하나만 메모리에 둠). */
export async function exportZip(
  src: CutSource, regions: Rect[], out: OutputSettings, onProgress: (done: number, total: number) => void,
) {
  const zip = new JSZip();
  for (let i = 0; i < regions.length; i++) {
    zip.file(fileName(out.prefix, i), await toPng(renderOutput(src, regions[i], out)));
    onProgress(i + 1, regions.length);
    await new Promise((r) => setTimeout(r, 0)); // UI 갱신 틈
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  download(blob, `${out.prefix.trim() || 'emoticon'}_${regions.length}.zip`);
}
