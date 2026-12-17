// 투명 영역 표시용 체커보드 (2×2 px, Konva fillPatternScale로 확대해 사용)
export function makeChecker(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a3a3a'; g.fillRect(0, 0, 2, 2);
  g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, 1, 1); g.fillRect(1, 1, 1, 1);
  return c;
}
