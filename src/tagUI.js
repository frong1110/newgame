// 태그 표기(#구속)와 호버 툴팁. 카드·상태 창이 함께 쓴다. 설명은 game.json 의 tagInfo.
import { GAME, TAGS } from './data/index.js';

export const isTag = (name) => !!GAME.tagInfo[name] && name !== '_doc';

// 태그 칩 그리기. 돌려주는 사각형은 호버 판정용
export function drawTagChip(ctx, name, x, y, { size = 13, align = 'left' } = {}) {
  const label = `#${name}`;
  ctx.font = `bold ${size}px sans-serif`;
  const w = ctx.measureText(label).width;
  const left = align === 'center' ? x - w / 2 : x;
  ctx.fillStyle = GAME.tagInfo[name].color;
  ctx.textAlign = 'left';
  ctx.fillText(label, left, y);
  return { x: left - 3, y: y - size, w: w + 6, h: size + 6 };
}

export const inRect = (r, m, pad = 0) => !!(r && m && m.x >= r.x - pad && m.x <= r.x + r.w + pad && m.y >= r.y - pad && m.y <= r.y + r.h + pad);

// 툴팁: 현재 태그 개수(count)가 있으면 도달한 단계에 표시
export function drawTagTooltip(ctx, name, mx, my, count = null) {
  const info = GAME.tagInfo[name];
  const lines = [{ t: `#${name}` + (count != null ? `  (보유 ${count}개)` : ''), c: info.color, b: true }];
  TAGS.thresholds.forEach((n, i) => {
    const on = count != null && count >= n;
    lines.push({ t: `${n}개: ${info.stages[i]}`, c: on ? '#ffffff' : '#8fa3bb', b: on });
  });
  lines.push({ t: '※ 휘두르기 끝부분 적중에서 확률 발동 (몸통·부가 연결 지점은 절반)', c: '#6f8197', b: false, s: 11 });
  ctx.font = '13px sans-serif';
  const w = 340, lh = 18;
  // 줄바꿈
  const rows = [];
  for (const l of lines) {
    ctx.font = `${l.b ? 'bold ' : ''}${l.s ?? 13}px sans-serif`;
    let cur = '';
    for (const ch of l.t) {
      if (ctx.measureText(cur + ch).width > w - 20) { rows.push({ ...l, t: cur }); cur = ch; } else cur += ch;
    }
    rows.push({ ...l, t: cur });
  }
  const h = rows.length * lh + 14;
  const x = Math.min(960 - w - 8, Math.max(8, mx + 14));
  const y = my + 16 + h > 532 ? Math.max(8, my - h - 10) : my + 16; // 아래가 모자라면 커서 위쪽에
  ctx.fillStyle = 'rgba(8,12,20,0.96)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = info.color;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  rows.forEach((r, i) => {
    ctx.font = `${r.b ? 'bold ' : ''}${r.s ?? 13}px sans-serif`;
    ctx.fillStyle = r.c;
    ctx.textAlign = 'left';
    ctx.fillText(r.t, x + 10, y + 20 + i * lh);
  });
}
