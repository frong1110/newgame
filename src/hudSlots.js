// 하단 HUD 슬롯 (설계안 '하단 HUD'): 화면 왼쪽 아래에 공격(X) · 당기기(C) · 대시(Shift) 3칸.
// 칸마다 아이콘, 오른쪽 아래 키, 재사용 대기 중에는 어두운 부채꼴과 남은 초, 마우스를 올리면 툴팁(이름·키·설명·쿨타임).
//   공격(관성 칸 표시로 바뀜, 아래 stateOf): 누를 때마다 기본 공격 1회(쿨타임 없음), 관성 스킬이 있으면 칸 아래에 관성 칸(최대 5).
//   당기기: pullChain.cooldown. 대시: 사슬 대시면 충전 수 배지(왼쪽 위)와, 충전이 0일 때만 부채꼴·숫자
// 슬롯 바로 아래에 체력 하트 줄(최대 체력 칸 수, 남은 체력만큼 빨강)
// 이름·키·설명은 game.json 의 hudSlots, 쿨타임은 플레이어 수치에서 읽는다.
import { GAME } from './data/index.js';

const SIZE = 60, PC_SIZE = 48, GAP = 12, BOTTOM = 6, LEFT = 16, TOUCH_CSS_SIZE = 36, HEART = 16, HEART_GAP = 4; // 하트는 슬롯 바로 아래 // 터치 기기는 방향 패드 오른쪽의 바닥 빈 공간에 놓는다

// 슬롯 위치. PC: 왼쪽 아래. 터치: 방향 패드(DOM)의 오른쪽, 패드 바닥에 맞춰 (캔버스는 화면에 맞게 줄어들므로 화면 픽셀 → 캔버스 좌표로 바꾼다)
function layout(canvas, isTouch) {
  let x0 = LEFT, bottom = BOTTOM, size = PC_SIZE; // 하단 UI 띠(game.json uiBandHeight 80)에 슬롯 + 하트 줄이 들어가도록 PC 슬롯은 SIZE(그리기 기준 60)보다 작게
  const pad = isTouch ? document.querySelector('[data-dpad]') : null;
  const pr = pad?.getBoundingClientRect();
  if (pr && pr.width > 0) {
    const cr = canvas.getBoundingClientRect();
    const k = canvas.width / cr.width;
    size = TOUCH_CSS_SIZE * k;
    x0 = (pr.right - cr.left) * k + 14 * k;
    // 세로는 PC 와 같이 하단 UI 띠 안에 둔다 (패드 높이에 맞추면 띠 위로 올라와 게임 화면을 가림)
  }
  const sc = size / SIZE; // 터치는 슬롯이 작아지므로 하트도 같은 비율로
  const heart = { x: x0, size: HEART * sc, gap: HEART_GAP * sc, y: canvas.height - bottom - HEART * sc };
  const lift = HEART * sc + 6 * sc; // 하트 줄만큼 슬롯을 위로 올린다
  const slots = GAME.hudSlots.map((s, i) => ({ ...s, size, x: x0 + i * (size + GAP * sc), y: canvas.height - bottom - size - lift }));
  return { slots, heart };
}

// 하트 하나 (x, y 는 왼쪽 위, s 는 한 변). full 이면 빨강, 아니면 속이 빈 어두운 하트
function drawHeart(ctx, x, y, s, full) {
  const cx = x + s / 2;
  ctx.beginPath();
  ctx.moveTo(cx, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 0.15, y + s * 0.5, x + s * 0.1, y - s * 0.05, cx, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.9, y - s * 0.05, x + s * 1.15, y + s * 0.5, cx, y + s * 0.9);
  ctx.closePath();
  ctx.fillStyle = full ? '#e84a5f' : 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = full ? '#ffb3bd' : 'rgba(255,255,255,0.4)';
  ctx.stroke();
}

// 체력 하트 줄: 최대 체력 칸 수만큼, 남은 체력만큼 빨갛게 (사망은 아직 없어 0 에서 멈춤)
function drawHearts(ctx, heart, player) {
  const max = player.stats.maxHp;
  for (let i = 0; i < max; i++) drawHeart(ctx, heart.x + i * (heart.size + heart.gap), heart.y, heart.size, i < player.hp);
}

// 슬롯 하나의 현재 상태 { cd(남은 초), total(전체 초), gauge(0~1 또는 null), badge(숫자 또는 null), dim, active, extra(툴팁 쿨타임 줄) }
function stateOf(id, p) {
  const W = p.weapon;
  if (id === 'attack') {
    const on = p.inertiaOn;
    return {
      cd: 0,
      total: 0,
      pips: on ? { n: p.inertia, max: W.inertiaMax } : null, // 관성 칸 (최대면 X 길게 = 강화 공격)
      active: p.attackTimer > 0,
      extra: on ? `쿨타임: 없음 · 관성 ${p.inertia}/${W.inertiaMax}${p.inertiaMaxed ? ' (X 길게 = 강화 공격)' : ''}` : '쿨타임: 없음',
    };
  }
  if (id === 'pull') {
    const C = p.stats.pullChain;
    return {
      cd: Math.max(0, p.specialCooldownTimer),
      total: C.cooldown,
      dim: !p.usesChainWeapon,
      active: p.pullChain.active || p.flail.active,
      extra: `쿨타임: ${C.cooldown}초 (같은 적은 ${C.repullLock}초간 다시 못 당김)`,
    };
  }
  const D = p.stats.dash;
  if (p.usesChain) {
    const C = p.stats.chain;
    const empty = p.dashCharges <= 0;
    return {
      cd: empty ? Math.max(0, p.dashChargeTimer) : 0,
      total: C.rechargeTime,
      badge: p.dashChargeMax > 1 ? p.dashCharges : null,
      active: p.chain.active,
      extra: `쿨타임: ${C.rechargeTime.toFixed(2)}초 · 충전 ${p.dashChargeMax}회`,
    };
  }
  const airOut = !p.onGround && p.airDashesUsed >= D.maxAirDashes;
  return { cd: Math.max(0, p.dashCooldownTimer), total: D.cooldown, dim: airOut, active: p.dashTimer > 0, extra: `쿨타임: ${D.cooldown}초 (공중 ${D.maxAirDashes}회)` };
}

function icon(ctx, id, cx, cy, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (id === 'attack') { // 휘두르는 사슬 궤적 + 분동
    ctx.arc(cx - 6, cy + 8, 20, -1.2, 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 13, cy + 1, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'pull') { // 갈고리
    ctx.moveTo(cx - 16, cy + 12);
    ctx.lineTo(cx + 6, cy - 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 11, cy - 2, 8, -2.2, 1.2);
    ctx.stroke();
  } else { // 대시: 화살표 두 개
    for (const o of [-8, 6]) {
      ctx.moveTo(cx + o - 6, cy - 12);
      ctx.lineTo(cx + o + 6, cy);
      ctx.lineTo(cx + o - 6, cy + 12);
    }
    ctx.stroke();
  }
}

function wrap(ctx, text, x, y, maxW, lh) {
  let line = '';
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = ch;
      y += lh;
    } else line += ch;
  }
  ctx.fillText(line, x, y);
  return y;
}

// 캔버스 위 마우스 위치(캔버스 좌표)를 따라가는 함수를 돌려준다
export function trackHudMouse(canvas) {
  let m = null;
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    m = { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
  });
  canvas.addEventListener('mouseleave', () => { m = null; });
  return () => m;
}

// mouse: 캔버스 좌표의 마우스 위치(없으면 null) — 칸 위면 툴팁을 그린다
export function drawHudSlots(ctx, canvas, player, mouse, isTouch = false) {
  let hovered = null;
  const { slots, heart } = layout(canvas, isTouch);
  drawHearts(ctx, heart, player);
  for (const s of slots) {
    const st = stateOf(s.id, player);
    const f = s.size / SIZE; // 터치는 슬롯 크기가 다르므로 60px 기준으로 그린 것을 확대·축소
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(f, f);
    const x = 0, y = 0;
    ctx.globalAlpha = st.dim ? 0.45 : 1;
    ctx.fillStyle = 'rgba(15,20,28,0.78)';
    ctx.fillRect(x, y, SIZE, SIZE);
    ctx.strokeStyle = st.active ? '#9fe6ff' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, SIZE - 2, SIZE - 2);
    icon(ctx, s.id, x + SIZE / 2, y + SIZE / 2, st.active ? '#ffffff' : '#cfd8e3');
    ctx.globalAlpha = 1;
    // 쿨타임: 남은 비율만큼 어두운 부채꼴 + 남은 초
    if (st.cd > 0 && st.total > 0) {
      const k = Math.min(1, st.cd / st.total);
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, SIZE, SIZE);
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(x + SIZE / 2, y + SIZE / 2);
      ctx.arc(x + SIZE / 2, y + SIZE / 2, SIZE, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(st.cd >= 10 ? Math.ceil(st.cd) : st.cd.toFixed(1), x + SIZE / 2, y + SIZE / 2 + 6);
    }
    // 키 (오른쪽 아래)
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffcc4d';
    ctx.fillText(s.key, x + SIZE - 5, y + SIZE - 5);
    // 충전 배지 (왼쪽 위)
    if (st.badge != null) {
      ctx.fillStyle = '#2f6f8f';
      ctx.fillRect(x + 2, y + 2, 18, 16);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(st.badge), x + 11, y + 14);
    }
    // 관성 칸 (칸 아래): 쌓인 만큼 금색, 최대면 밝게
    if (st.pips) {
      const { n, max } = st.pips, g = 2, w = (SIZE - g * (max - 1)) / max;
      for (let i = 0; i < max; i++) {
        ctx.fillStyle = i < n ? (n >= max ? '#ffe9a0' : '#ffcc4d') : 'rgba(255,255,255,0.25)';
        ctx.fillRect(x + i * (w + g), y + SIZE + 4, w, 5);
      }
    }
    ctx.textAlign = 'left';
    ctx.restore();
    if (mouse && mouse.x >= s.x && mouse.x <= s.x + s.size && mouse.y >= s.y && mouse.y <= s.y + s.size) hovered = { s, st };
  }
  if (hovered) drawTooltip(ctx, canvas, hovered.s, hovered.st);
}

function drawTooltip(ctx, canvas, s, st) {
  const w = 250, pad = 10;
  const x = Math.min(canvas.width - w - 8, Math.max(8, s.x + s.size / 2 - w / 2));
  ctx.font = '13px sans-serif';
  const lines = [s.desc, st.extra];
  // 높이를 먼저 계산 (줄바꿈 수)
  let h = 34;
  for (const t of lines) {
    let line = '', n = 1;
    for (const ch of t) { if (ctx.measureText(line + ch).width > w - pad * 2 && line) { n++; line = ch; } else line += ch; }
    h += n * 17 + 4;
  }
  const y = s.y - h - 8;
  ctx.fillStyle = 'rgba(10,14,20,0.94)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`${s.name}  [${s.key}]`, x + pad, y + 22);
  ctx.font = '13px sans-serif';
  let ty = y + 42;
  lines.forEach((t, i) => {
    ctx.fillStyle = i === 0 ? '#cfd8e3' : '#ffcc4d';
    ty = wrap(ctx, t, x + pad, ty, w - pad * 2, 17) + 21;
  });
}
