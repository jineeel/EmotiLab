// 읽기 전용: PSD 구조와 지원 여부 점검. 파일은 수정하지 않는다.
import { readFileSync } from 'node:fs';
import { readPsd } from 'ag-psd';

const FEATURES = {
  effects: '레이어 스타일(effects)', text: '텍스트 레이어', placedLayer: '스마트 오브젝트',
  adjustment: '조정 레이어', vectorMask: '벡터 마스크', mask: '레이어 마스크',
  vectorFill: '셰이프 채움', clipping: '클리핑 마스크', animationFrames: '타임라인 애니메이션',
};
for (const file of process.argv.slice(2)) {
  console.log('\n=== ' + file);
  try {
    const psd = readPsd(readFileSync(file), {
      skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true,
    });
    const stats = { layers: 0, groups: 0, hidden: 0, blend: {}, feat: {} };
    const walk = (list, depth, out) => {
      for (const l of list ?? []) {
        stats.layers++;
        if (l.children) stats.groups++;
        if (l.hidden) stats.hidden++;
        const bm = l.blendMode ?? 'normal'; stats.blend[bm] = (stats.blend[bm] ?? 0) + 1;
        for (const k of Object.keys(FEATURES)) if (l[k] || (k === 'clipping' && l.clipping)) stats.feat[k] = (stats.feat[k] ?? 0) + 1;
        if (out.length < 12) out.push('  '.repeat(depth) + (l.children ? '[G] ' : '- ') + l.name);
        walk(l.children, depth + 1, out);
      }
    };
    const lines = [];
    walk(psd.children, 0, lines);
    console.log(`size ${psd.width}x${psd.height}, bits ${psd.bitsPerChannel}, mode ${psd.colorMode}`);
    console.log(`layers ${stats.layers} (groups ${stats.groups}, hidden ${stats.hidden})`);
    console.log('blend modes', JSON.stringify(stats.blend));
    console.log('features', Object.entries(stats.feat).map(([k, v]) => `${FEATURES[k]}:${v}`).join(', ') || '없음');
    console.log(lines.join('\n'));
  } catch (e) { console.log('ERROR', e.message); }
}
