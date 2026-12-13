// 상태 창 (Tab): 보유 증강과 현재 스탯. 게임은 멈추고, 다시 Tab 이나 Esc 로 닫는다.
// 스탯 목록은 game.json 의 statusStats (label, path(player.stats 안의 경로), fmt: num|pct|sec, hideZero, when)
import { GAME, PLAYER, AUGMENTS } from './data/index.js';

import { isTag, drawTagChip, inRect, drawTagTooltip } from './tagUI.js';
import { tagStage } from './tags.js';
import { augmentText } from './skills.js';
const W = 960, H = 540;

function text(ctx, str, x, y, { size = 14, color = '#fff', bold = false, align = 'left' } = {}) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
  ctx.textAlign = 'left';
}

const pathGet = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const round = (v) => Math.round(v * 100) / 100;

function fmt(kind, v) {
  if (kind === 'pct') return `${round(v * 100)}%`;
  if (kind === 'sec') return `${round(v)}초`;
  return `${round(v)}`;
}

// 조건 있는 줄(when): 사슬 대시일 때만, 관성 스킬이 있을 때만
function visible(row, stats) {
  if (row.when === 'chain') return stats.dash.mode === 'chain';
  if (row.when === 'inertia') return stats.chainWeapon.inertiaEnabled;
  if (row.when === 'link') return stats.chainWeapon.linkEnabled;
  return true;
}

// 줄 하나의 { label, now, base } (base 가 now 와 같으면 강조하지 않음)
function valueOf(row, player) {
  const s = player.stats;
  if (row.kind === 'hp') return { now: `${player.hp} / ${s.maxHp}`, base: null };
  const now = row.kind === 'chainDamage' ? player.chainDamage : pathGet(s, row.path);
  const base = row.kind === 'chainDamage' ? PLAYER.chainWeapon.combo[0].damage : pathGet(PLAYER, row.path);
  return { now: fmt(row.fmt, now), base: Math.abs(now - base) > 1e-9 ? fmt(row.fmt, base) : null, raw: now };
}

// 증강 목록 스크롤: 한 번에 STATUS_VISIBLE 개를 보여 주고 휠·↑↓·터치 드래그로 한 칸씩 움직인다
const STATUS_VISIBLE = 8;
let scroll = 0;
export function resetStatusScroll() { scroll = 0; }
export function scrollStatus(delta, total) {
  scroll = Math.max(0, Math.min(Math.max(0, total - STATUS_VISIBLE), scroll + delta));
}

export function drawStatusPanel(ctx, player, skillTree, mouse = null) {
  let tip = null; // 마우스가 올라간 태그 { name, count }
  ctx.fillStyle = 'rgba(8,12,20,0.95)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, '상태', W / 2, 46, { size: 26, bold: true, align: 'center' });
  text(ctx, 'Tab / Esc 로 닫기', W / 2, 70, { size: 13, color: '#8fa3bb', align: 'center' });

  // 왼쪽: 보유 증강 (등급 색, 효과 문구)
  text(ctx, '증강', 60, 112, { size: 18, bold: true, color: '#78d6ff' });
  const augs = skillTree.augments;
  if (!augs.length) text(ctx, '아직 증강이 없어요 (상자를 열면 얻어요)', 60, 145, { size: 14, color: '#8fa3bb' });
  scroll = Math.max(0, Math.min(Math.max(0, augs.length - STATUS_VISIBLE), scroll));
  augs.slice(scroll, scroll + STATUS_VISIBLE).forEach((a, i) => {
    const def = AUGMENTS.list.find((x) => x.id === a.id);
    const R = AUGMENTS.rarities[a.rarity];
    const y = 142 + i * 40;
    text(ctx, def.name, 60, y, { size: 16, bold: true });
    let tx = 200;
    for (const nm of def.tags?.length ? def.tags : [def.tag]) {
      if (isTag(nm)) {
        const r = drawTagChip(ctx, nm, tx, y);
        tx = r.x + r.w + 6;
        if (inRect(r, mouse, 3)) tip = { name: nm, count: player.stats.tags[GAME.tagInfo[nm].key] };
      } else { text(ctx, nm, tx, y, { size: 13, color: '#8fa3bb' }); tx += nm.length * 13 + 8; }
    }
    text(ctx, `· ${R.name}`, tx, y, { size: 13, color: R.color });
    text(ctx, augmentText(def, a.rarity), 60, y + 18, { size: 13, color: '#cfd8e3' });
  });
  if (augs.length > STATUS_VISIBLE) { // 스크롤 막대 + 위치 안내
    const top = 128, h = STATUS_VISIBLE * 40 - 4;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(472, top, 4, h);
    ctx.fillStyle = '#78d6ff';
    ctx.fillRect(472, top + (h * scroll) / augs.length, 4, (h * STATUS_VISIBLE) / augs.length);
    text(ctx, `휠 · ↑↓ 로 스크롤 (${scroll + 1}–${Math.min(augs.length, scroll + STATUS_VISIBLE)} / ${augs.length})`, 60, 142 + 7 * 40 + 38, { size: 13, color: '#8fa3bb' });
  }

  // 오른쪽: 현재 스탯 (기본값에서 달라진 것은 '기본 → 현재' 로 강조)
  text(ctx, '스탯', 500, 112, { size: 18, bold: true, color: '#78d6ff' });
  // 줄이 많으면(태그 증강을 많이 모았을 때) 2열 + 작은 글씨로 화면 안에 맞춘다
  const rows = GAME.statusStats.filter((row) => visible(row, player.stats) && !(row.hideZero && valueOf(row, player).raw === 0));
  const perCol = 16, two = rows.length > perCol;
  const colW = two ? 220 : 400, size = two ? 12 : 14, rowH = two ? 22 : 24;
  rows.forEach((row, i) => {
    const col = two ? Math.floor(i / perCol) : 0;
    const x = 480 + col * (colW + 20), y = 142 + (i % (two ? perCol : rows.length)) * rowH;
    const v = valueOf(row, player);
    text(ctx, row.label, x, y, { size, color: '#cfd8e3' });
    if (v.base != null) text(ctx, `${v.base} → ${v.now}`, x + colW, y, { size, bold: true, color: '#ffcc4d', align: 'right' });
    else text(ctx, v.now, x + colW, y, { size, align: 'right' });
  });

  // 태그 합계: #태그 개수와 공명 단계 (마우스를 올리면 효과)
  text(ctx, '태그', 60, 486, { size: 14, bold: true, color: '#78d6ff' });
  let tgx = 110;
  for (const name of Object.keys(GAME.tagInfo)) {
    if (name === '_doc') continue;
    const n = player.stats.tags[GAME.tagInfo[name].key];
    if (!n) continue;
    const r = drawTagChip(ctx, name, tgx, 486);
    const st = tagStage(player, GAME.tagInfo[name].key);
    const cnt = `×${n}${st >= 0 ? `·${st + 1}단계` : ''}`;
    text(ctx, cnt, r.x + r.w + 2, 486, { size: 12, color: '#cfd8e3' });
    if (inRect(r, mouse, 3)) tip = { name, count: n };
    ctx.font = '12px sans-serif';
    tgx += r.w + ctx.measureText(cnt).width + 16;
  }
  if (tgx === 110) text(ctx, '없음', 110, 486, { size: 13, color: '#8fa3bb' });

  // 아래: 보유 스킬(갈래) 한 줄
  const skills = [...skillTree.owned].map((id) => skillTree.byId[id].name);
  text(ctx, '스킬', 60, 508, { size: 14, bold: true, color: '#78d6ff' });
  let sk = skills.length ? skills.join(' · ') : '없음';
  ctx.font = '13px sans-serif';
  while (ctx.measureText(sk).width > 800 && sk.length > 3) sk = sk.slice(0, -2); // 너무 길면 줄임
  text(ctx, sk === skills.join(' · ') || !skills.length ? sk : `${sk}…`, 110, 508, { size: 13, color: '#cfd8e3' });
  if (tip) drawTagTooltip(ctx, tip.name, mouse.x, mouse.y, tip.count);
}
