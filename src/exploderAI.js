// 자폭형 몬스터 AI (맵·몬스터 설계안 '자폭형 = 결정 쥐: 위치를 강요, 결정이 터지며 넓은 범위 피해').
//   순찰 → 플레이어가 같은 높이 aggroRange 안이면 다른 적보다 빠르게(chaseSpeed) 달려듦
//   → triggerRange 안이면 멈춰서 fuseTime(0.5초) 동안 빠르게 깜빡임(전조) → 터짐
//   터지면 explodeRadius 안의 플레이어에게 playerDamage(2), 다른 몬스터(아군)에게 enemyDamage(40)를 준다 (combat.js resolveExplosions).
//   전조 중에는 맞아도 경직·밀림이 없고(armored) 끊기지 않는다 — 죽여야 막을 수 있다. 사슬로 당겨도 전조는 이어져 그 자리에서 터진다.
// 수치는 enemies.json 의 ai 항목.
export class ExploderAI {
  constructor(cfg) {
    this.cfg = cfg;
    this.reset();
  }

  reset() {
    this.state = 'idle'; // idle | fuse
    this.timer = 0;
  }

  get holdsFacing() { return this.state === 'fuse'; }
  get armored() { return this.state === 'fuse'; }
  attackBox() { return null; }
  interrupt() {} // 제어 효과로도 전조는 끊기지 않는다

  // 전조 시간은 경직·끌려옴 중에도 흐른다 (enemy.update 가 매 프레임 먼저 부름)
  tick(e, dt) {
    if (this.state !== 'fuse') return;
    this.timer -= dt;
    if (this.timer > 0) return;
    const C = this.cfg;
    e.explosion = { x: e.x + e.w / 2, y: e.y + e.h / 2, r: C.explodeRadius, playerDamage: C.playerDamage, enemyDamage: C.enemyDamage };
    e.selfDestruct = true; // 자폭은 플레이어의 처치가 아님 (흡혈 등 처치 효과 없음)
    e.hp = 0;
    e.die();
  }

  update(e, dt, target, world) {
    const C = this.cfg;
    if (this.state === 'fuse') return 0;
    if (!target) return e.dir * e.stats.moveSpeed;
    const dx = target.x + target.w / 2 - (e.x + e.w / 2);
    const dy = target.y + target.h / 2 - (e.y + e.h / 2);
    if (Math.abs(dx) > C.aggroRange || Math.abs(dy) > C.aggroDy) return e.dir * e.stats.moveSpeed; // 순찰
    e.dir = Math.sign(dx) || e.dir;
    if (Math.abs(dx) <= C.triggerRange) {
      this.state = 'fuse';
      this.timer = C.fuseTime;
      return 0;
    }
    return e.groundAhead(world) ? e.dir * C.chaseSpeed : 0;
  }

  draw(ctx, px, py, e) {
    if (this.state !== 'fuse') return;
    const C = this.cfg;
    const on = Math.floor(this.timer / C.blinkInterval) % 2 === 0; // 빠른 깜빡임
    ctx.fillStyle = on ? '#ffffff' : '#ff3b3b';
    ctx.fillRect(px, py, e.w, e.h);
    ctx.strokeStyle = 'rgba(255,80,80,0.55)'; // 터질 범위
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px + e.w / 2, py + e.h / 2, C.explodeRadius, 0, Math.PI * 2);
    ctx.stroke();
  }
}
