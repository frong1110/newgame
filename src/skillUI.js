// 스킬 선택 창(방 클리어 시)과 스킬 트리 창(K) 그리기
import { GAME } from './data/index.js';
import { isTag, drawTagChip, inRect, drawTagTooltip } from './tagUI.js';
const W = 960, H = 540;

function dim(ctx, alpha = 0.7) {
  ctx.fillStyle = `rgba(8,12,20,${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

function text(ctx, str, x, y, { size = 16, color = '#fff', align = 'left', bold = false } = {}) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
  ctx.textAlign = 'left';
}

// 폭에 맞게 줄바꿈해서 여러 줄로 그린다 (가운데 정렬)
function wrapText(ctx, str, cx, y, maxWidth, lineHeight, opts) {
  ctx.font = `${opts.bold ? 'bold ' : ''}${opts.size}px sans-serif`;
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => text(ctx, l, cx, y + i * lineHeight, { ...opts, align: 'center' }));
}

// 선택 창 카드 위치 (그리기와 터치·클릭 판정이 같이 쓴다)
const CARD = { w: 230, h: 190, gap: 30, y: 190 };
export function choiceCardRect(i, n) {
  const total = n * CARD.w + (n - 1) * CARD.gap;
  return { x: W / 2 - total / 2 + i * (CARD.w + CARD.gap), y: CARD.y, w: CARD.w, h: CARD.h };
}
// (x, y) 에 있는 카드 번호 (없으면 -1)
export function hitTestChoice(n, x, y) {
  for (let i = 0; i < n; i++) {
    const r = choiceCardRect(i, n);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i;
  }
  return -1;
}

// 호버 확대 애니메이션: 카드마다 배율(1 = 기본). 마우스를 올린 카드는 커지고 나머지는 그만큼 줄어 줄 전체 폭은 그대로
let anim = { key: null, f: [] };

export function drawChoicePanel(ctx, choices, selected, skillTree, room, heading = { title: `방 ${room} 클리어!`, sub: '스킬을 하나 고르세요' }, touch = false, hover = -1, mouse = null) {
  dim(ctx);
  text(ctx, heading.title, W / 2, 110, { size: 30, bold: true, align: 'center' });
  text(ctx, heading.sub, W / 2, 145, { size: 18, color: '#cfd8e3', align: 'center' });

  const n = choices.length;
  const cw = CARD.w, ch = CARD.h;
  if (anim.key !== choices) anim = { key: choices, f: choices.map(() => 1) }; // 새 선택 창이면 처음 크기로
  const grow = GAME.choiceHoverGrow;
  // 목표 배율: 올린 카드 1+grow, 나머지는 합이 n 이 되도록 (1 - grow/(n-1))
  const target = (i) => (hover < 0 || n < 2 ? 1 : i === hover ? 1 + grow : 1 - grow / (n - 1));
  anim.f = anim.f.map((f, i) => f + (target(i) - f) * GAME.choiceHoverEase);

  // 줄 전체 폭(카드 폭 합 + 간격)은 고정, 카드 폭만 배율대로 나눠 왼쪽부터 놓는다
  let tip = null; // 마우스가 올라간 태그 칩
  const total = n * cw + (n - 1) * CARD.gap;
  let cursor = W / 2 - total / 2;
  choices.forEach((s, i) => {
    const f = anim.f[i];
    const base = choiceCardRect(i, n); // 기본 위치에 그린 카드를 배율·위치만 옮겨서 보여 준다
    const cx = cursor + (cw * f) / 2;
    cursor += cw * f + CARD.gap;
    ctx.save();
    ctx.translate(cx, base.y + ch / 2);
    ctx.scale(f, f);
    ctx.translate(-(base.x + cw / 2), -(base.y + ch / 2));
    const { x, y } = base;
    const sel = i === selected;
    ctx.fillStyle = sel ? '#2c3e57' : '#1b2533';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = sel ? '#ffcc4d' : (s.cornerColor ?? '#4a5a70'); // 증강은 등급 색 테두리
    ctx.lineWidth = sel ? 3 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    text(ctx, `${i + 1}`, x + 14, y + 28, { size: 16, color: '#8fa3bb', bold: true });
    text(ctx, s.cornerLabel ?? (s.branchLabel ? `${s.branchLabel} ${s.tierLabel}단계` : skillTree.trees[s.tree].name), x + cw - 14, y + 28, { size: 13, color: s.cornerColor ?? '#78d6ff', align: 'right' });
    text(ctx, s.name, x + cw / 2, y + 82, { size: 22, bold: true, align: 'center', color: sel ? '#ffcc4d' : '#fff' });
    wrapText(ctx, s.description, x + cw / 2, y + 112, cw - 28, 19, { size: 14, color: '#cfd8e3' });
    if (s.tag) { // 증강: 카드 아래에 #태그 (조합 증강은 둘 다, 마우스를 올리면 공명 효과)
      const names = s.tags?.length ? s.tags : [s.tag];
      names.forEach((nm, k) => {
        const tx = x + cw / 2 + (k - (names.length - 1) / 2) * 76;
        if (!isTag(nm)) return text(ctx, nm, tx, y + 172, { size: 13, color: '#8fa3bb', align: 'center' });
        const r = drawTagChip(ctx, nm, tx, y + 172, { size: 14, align: 'center' });
        const m0 = mouse && { x: base.x + cw / 2 + (mouse.x - cx) / f, y: base.y + ch / 2 + (mouse.y - base.y - ch / 2) / f }; // 카드 확대 전 좌표로 되돌림
        if (inRect({ x: tx - 36, y: r.y, w: 72, h: r.h }, m0, 2)) tip = nm;
      });
    }
    if (s.requires.length) {
      const req = s.requires.map((r) => skillTree.byId[r].name).join(', ');
      text(ctx, `← ${req}`, x + cw / 2, y + 174, { size: 12, color: '#8fa3bb', align: 'center' });
    }
    ctx.restore();
  });
  text(ctx, touch ? '카드를 탭해서 고르고, 같은 카드를 한 번 더 탭하면 확정' : '카드에 마우스를 올리고 클릭하면 확정 · 1·2·3 또는 ←→ 로 고르고 Enter / Space / X 로 확정', W / 2, 430, { size: 14, color: '#8fa3bb', align: 'center' });
  if (tip) drawTagTooltip(ctx, tip, mouse.x, mouse.y);
}

// 트리 화면의 노드 위치 계산 (그리기와 클릭 판정이 같이 쓴다). 트리는 가로로 나란히 놓는다
const NODE_W_MAX = 196, COL_GAP = 16, TREE_GAP = 44;
// 단계가 4개 이상인 트리는 칸을 낮춰서 화면 아래에 걸리지 않게 한다 (다른 트리는 그대로)
const rowsOf = (t) => Math.max(...t.skills.map((s) => s.pos[1])) + 1;
const cellOf = (t) => (rowsOf(t) >= 4 ? { h: 70, gap: 8 } : { h: 86, gap: 22 });
const TOP = 168;
export function treeLayout(skillTree, page = 0) {
  const trees = Object.values(skillTree.trees).filter((t) => (t.page ?? 0) === page);
  const colsOf = (t) => Math.max(...t.skills.map((s) => s.pos[0])) + 1;
  // 칸이 많은 페이지(태그 5열)는 화면에 맞게 노드 폭을 줄인다
  const totalCols = trees.reduce((sum, t) => sum + colsOf(t), 0);
  const NODE_W = Math.min(NODE_W_MAX, Math.floor((W - 40 - (totalCols - trees.length) * COL_GAP - (trees.length - 1) * TREE_GAP) / totalCols));
  const widthOf = (t) => colsOf(t) * NODE_W + (colsOf(t) - 1) * COL_GAP;
  const total = trees.reduce((sum, t) => sum + widthOf(t), 0) + (trees.length - 1) * TREE_GAP;
  const headers = [];
  const nodes = [];
  let left = W / 2 - total / 2;
  for (const tree of trees) {
    const cell = cellOf(tree);
    headers.push({ name: tree.name, x: left, w: widthOf(tree), branches: tree.branches, nodeW: NODE_W });
    for (const s of tree.skills) {
      nodes.push({ skill: s, x: left + s.pos[0] * (NODE_W + COL_GAP), y: TOP + s.pos[1] * (cell.h + cell.gap), w: NODE_W, h: cell.h });
    }
    left += widthOf(tree) + TREE_GAP;
  }
  return { headers, nodes };
}

// 캔버스 좌표 (x, y) 에 있는 스킬 id (없으면 null)
export function hitTestTree(skillTree, x, y, page = 0) {
  const n = treeLayout(skillTree, page).nodes.find((n) => x >= n.x && x < n.x + n.w && y >= n.y && y < n.y + n.h);
  return n ? n.skill.id : null;
}

export function drawTreePanel(ctx, skillTree, cursorId, page = 0) {
  dim(ctx, 0.85);
  text(ctx, '스킬 트리', W / 2, 46, { size: 26, bold: true, align: 'center' });
  text(ctx, '테스트용: 스킬을 클릭하거나 ↑↓ + Enter 로 배우기 / 해제 · R 초기화', W / 2, 72, { size: 13, color: '#8fa3bb', align: 'center' });
  const weaponName = skillTree.weapon === 'chain' ? '사슬' : '검';
  text(ctx, `주 무기: ${weaponName}  (Q 로 바꾸기, 테스트용)`, W / 2, 96, { size: 14, color: '#ffcc4d', align: 'center' });

  const { headers, nodes } = treeLayout(skillTree, page);
  text(ctx, `T: ${page === 0 ? '공용 증강(태그) 페이지로' : '무기·이동 트리로'}`, W - 20, 46, { size: 13, color: '#78d6ff', align: 'right' });
  const rectOf = Object.fromEntries(nodes.map((n) => [n.skill.id, n]));
  for (const h of headers) {
    text(ctx, h.name.includes('트리') ? h.name : `${h.name} 트리`, h.x, 128, { size: 17, bold: true, color: '#78d6ff' });
    (h.branches || []).forEach((b, i) =>
      text(ctx, b, h.x + i * (h.nodeW + COL_GAP) + h.nodeW / 2, 152, { size: 13, color: '#8fa3bb', align: 'center' }),
    );
  }

  // 선행 관계 선
  for (const { skill: s, x, y, w } of nodes) {
    for (const r of s.requires) {
      const a = rectOf[r];
      ctx.strokeStyle = skillTree.has(r) ? '#ffcc4d' : '#4a5a70';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x + a.w / 2, a.y + a.h);
      ctx.lineTo(x + w / 2, y);
      ctx.stroke();
    }
  }
  // 노드
  for (const { skill: s, x, y, w: nw, h: nh } of nodes) {
    const owned = skillTree.has(s.id);
    const open = skillTree.isLearnable(s.id);
    const todo = !skillTree.isImplemented(s.id);
    ctx.fillStyle = owned ? '#5a4a1a' : open ? '#22324a' : '#161d28';
    ctx.fillRect(x, y, nw, nh);
    ctx.strokeStyle = owned ? '#ffcc4d' : open ? '#cfd8e3' : '#3a4656';
    ctx.lineWidth = owned ? 3 : 1;
    if (todo) ctx.setLineDash([4, 4]);
    ctx.strokeRect(x + 0.5, y + 0.5, nw - 1, nh - 1);
    ctx.setLineDash([]);
    if (s.id === cursorId) {
      ctx.strokeStyle = '#78d6ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 4.5, y - 4.5, nw + 9, nh + 9);
    }
    const color = owned ? '#ffcc4d' : open ? '#fff' : '#6b7a8c';
    text(ctx, s.name, x + nw / 2, y + 22, { size: 15, bold: true, color, align: 'center' });
    if (todo) text(ctx, '준비 중', x + nw - 8, y + 16, { size: 11, color: '#8fa3bb', align: 'right' });
    wrapText(ctx, s.description, x + nw / 2, y + 42, nw - 16, 15, { size: 12, color: owned || open ? '#cfd8e3' : '#56657a' });
  }

  // 범례
  const ly = H - 22;
  [['#ffcc4d', '보유'], ['#cfd8e3', '배울 수 있음'], ['#3a4656', '잠김']].forEach(([c, label], i) => {
    const x = W / 2 - 230 + i * 120;
    ctx.strokeStyle = c;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, ly - 12, 14, 14);
    text(ctx, label, x + 22, ly, { size: 13, color: '#cfd8e3' });
  });
  ctx.strokeStyle = '#3a4656';
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(W / 2 + 130, ly - 12, 14, 14);
  ctx.setLineDash([]);
  text(ctx, '준비 중 (설계만)', W / 2 + 152, ly, { size: 13, color: '#cfd8e3' });
  text(ctx, 'K 로 닫기', W - 20, ly, { size: 13, color: '#8fa3bb', align: 'right' });
}
