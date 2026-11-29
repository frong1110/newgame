// 방패형 몬스터 (맵·몬스터 설계안 '방패형 = 정면 방어, 뒤를 노리거나 사슬로 방패를 당겨 벗길 수 있음'): 철갑 간수.
//   - 방패는 바라보는 쪽(enemy.dir)에 있다. 앞에서 들어오는 직접 타격(휘두르기·투척 충돌 등)은 막혀 피해가 거의 없고(blockDamageMul),
//     방패에 부딪힌 플레이어가 가까이 있으면 결정 방패가 반격해 플레이어가 피해를 입는다(counterRange·counterCooldown).
//   - 뒤에서 치거나 상태이상·번개 연쇄·폭발 같은 '나눠 받는 피해'(takeShare)는 방패와 상관없다.
//   - 정면으로 막은 뒤 lockTime(1.5초) 동안은 방향을 고정하고 움직이지도 공격하지도 않는다(뒤를 칠 틈). 뒤에서 치면 방패를 무시하고 피해 backDamageMul(+20%).
//   - 공격(휘두름·후딜) 중에는 방패가 내려가 빈틈이 된다. C 당기기를 맞히면 무거운 적이라 끌려오지 않고 대신 방패가 벗겨져 breakTime 동안 막지 못한다.
// 수치는 enemies.json 의 shield 항목. 상태는 enemy.shieldBreak(벗겨진 남은 시간)·counterTimer·blockFlash·blocked.
export const shieldCfg = (e) => e.stats.shield ?? null;

// 방패가 올라가 있는가: 벗겨지지 않았고, 공격 중(휘두름·후딜)이 아님
export function shieldUp(e) {
  if (!shieldCfg(e) || e.shieldBreak > 0) return false;
  const st = e.ai?.state;
  return st !== 'active' && st !== 'recover';
}

// fromDir 방향으로 들어온 타격을 방패가 막는가 (공격한 쪽이 바라보는 쪽일 때)
export function blocksHit(e, fromDir) {
  return shieldUp(e) && fromDir !== 0 && e.dir === -fromDir;
}

// 막았을 때: 깎인 피해만 받고 경직·밀림 없음, 가까이 있는 플레이어에게 반격. 막혔는지는 e.blocked 로 알린다(결박·태그 효과 차단용)
export function onBlock(e, damage, player) {
  const S = shieldCfg(e);
  e.blocked = true;
  if (e.facingLock <= 0) { // 막은 뒤 방향 고정: 공격 취소, 그동안 돌아서지도 움직이지도 않음
    e.facingLock = S.lockTime;
    e.ai?.interrupt?.();
  }
  e.blockFlash = 0.15;
  e.hp -= damage * S.blockDamageMul;
  if (player && e.counterTimer <= 0 && Math.abs(player.x + player.w / 2 - (e.x + e.w / 2)) <= S.counterRange && Math.abs(player.y - e.y) < e.h) {
    e.counterTimer = S.counterCooldown;
    player.hurt(Math.sign(player.x + player.w / 2 - (e.x + e.w / 2)) || e.dir); // 반격: 방패에 부딪힌 충격
  }
}

// 뒤에서 들어온 타격(공격한 쪽이 바라보는 쪽의 반대)은 방패를 무시하고 피해가 늘어난다
export const backHitMul = (e, fromDir) => (shieldCfg(e) && fromDir !== 0 && e.dir === fromDir ? e.stats.shield.backDamageMul : 1);

// 방패 벗기기 (C 당기기): breakTime 동안 막지 못하고 잠깐 경직
export function breakShield(e) {
  const S = shieldCfg(e);
  e.shieldBreak = S.breakTime;
  e.stunTimer = Math.max(e.stunTimer, S.breakStun);
  e.ai?.interrupt?.();
}

export function updateShield(e, dt) {
  if (e.shieldBreak > 0) e.shieldBreak -= dt;
  if (e.counterTimer > 0) e.counterTimer -= dt;
  if (e.facingLock > 0) e.facingLock -= dt;
  if (e.blockFlash > 0) e.blockFlash -= dt;
}

// 방패 그리기: 앞쪽에 결정 방패. 막은 순간 하얗게, 벗겨지면 흐리게
export function drawShield(ctx, px, py, e) {
  if (!shieldCfg(e)) return;
  const up = shieldUp(e);
  const w = 8, x = e.dir > 0 ? px + e.w - 2 : px - w + 2;
  ctx.fillStyle = e.blockFlash > 0 ? '#ffffff' : up ? '#9fe7ff' : e.shieldBreak > 0 ? 'rgba(120,130,140,0.45)' : 'rgba(159,231,255,0.35)';
  ctx.fillRect(x, py - 2, w, e.h + 4);
  if (e.shieldBreak > 0) { // 벗겨진 방패: 남은 시간 막대
    ctx.fillStyle = '#9fe7ff';
    ctx.fillRect(px, py - 20, e.w * (e.shieldBreak / e.stats.shield.breakTime), 3);
  }
}
