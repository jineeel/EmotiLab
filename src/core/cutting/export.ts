import JSZip from 'jszip';
import { download } from '../io/download';
import { fitPng, type Fit } from './fit';
import { fileName, renderOutput } from './render';
import type { CutSource, OutputSettings, Rect } from './types';

export interface Prepared { index: number; name: string; fit: Fit }

/** 저장 전에 파일마다 용량(limit 바이트 이하)을 확인하고 필요하면 색을 줄인 결과를 만든다. 한 번에 하나씩 처리. */
export async function prepareOutputs(
  src: CutSource, regions: Rect[], out: OutputSettings, indices: number[], limit: number, onProgress: (done: number, total: number) => void,
): Promise<Prepared[]> {
  const list: Prepared[] = [];
  for (const i of indices) {
    list.push({ index: i, name: fileName(out.prefix, i), fit: await fitPng(renderOutput(src, regions[i], out), limit) });
    onProgress(list.length, indices.length);
    await new Promise((r) => setTimeout(r, 0)); // UI 갱신 틈
  }
  return list;
}

export function saveOne(p: Prepared) { download(p.fit.blob, p.name); }

export async function saveZip(list: Prepared[], prefix: string) {
  const zip = new JSZip();
  for (const p of list) zip.file(p.name, p.fit.blob);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  download(blob, `${prefix.trim() || 'emoticon'}_${list.length}.zip`);
}
