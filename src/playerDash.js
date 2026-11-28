import { moveAndCollide } from './physics.js';

// 플레이어 대시: 8방향 조준, 대시 / 대시 사슬 시작, 대시 이동, 잔상, 무적 판정.
// player.js 의 Player 에 메서드로 붙는다 (applyMixins). this 는 Player.
export class PlayerDash {
  // 대시 중이거나 사슬로 멈칫·날아가는 중 (조작 불가)
  get isDashing() {
    return this.dashTimer > 0 || this.chain.locksPlayer || this.pullChain.locksPlayer || this.flail.active || this.slamState !== null;
  }

  get isInvincible() {
    return this.invincibleTimer > 0 || this.dodgeTimer > 0;
  }

  get usesChain() {
    return this.stats.dash.mode === 'chain';
  }

  canDash(stunned) {
    if (stunned || this.isDashing || this.chain.active || this.pullChain.active || this.dashCooldownTimer > 0) return false;
    if (this.usesChain) return this.dashCharges > 0; // 사슬은 충전 수만 있고 공중 횟수 제한 없음
    return this.onGround || this.airDashesUsed < this.stats.dash.maxAirDashes;
  }

  // 방향키 입력 → 대시/사슬 방향 (단위 벡터). 대각선 대시 스킬이 없으면 좌우만
  aim(ix, iy, eightWay = this.stats.dash.directions === 8) {
    const y = eightWay ? iy : 0;
    if (ix === 0 && y === 0) return [this.facing, 0];
    const len = Math.hypot(ix, y);
    return [ix / len, y / len];
  }

  // 대시 키: 대시, 또는 사슬 스킬이 있으면 사슬 던지기
  useDash(ix, iy) {
    const [dx, dy] = this.aim(ix, iy);
    if (dx !== 0) this.facing = Math.sign(dx);
    // 공격을 끊고 사용 (캔슬)
    this.attackTimer = 0;
    this.comboTimer = 0;
    this.ghostTimer = 0;
    if (this.usesChain) {
      this.dashCharges--;
      this.chain.start(this, dx, dy);
      return;
    }
    const D = this.stats.dash;
    if (D.afterDashBonus > 0) this.dashBonusTimer = D.afterDashWindow; // 바람걸음(영웅)
    this.dashDirX = dx;
    this.dashDirY = dy;
    this.dashTimer = D.duration;
    this.dashCooldownTimer = D.cooldown;
    this.dodgeTimer = D.duration + D.invincibleExtra;
    if (!this.onGround) this.airDashesUsed++;
  }

  // 사슬 대시 충전: 최대 chain.charges 개, 하나씩 chain.rechargeTime 마다 찬다 (이동 갈래 1단계: 충전 2회·재사용 대기 -30%)
  updateDashCharges(dt) {
    const C = this.stats.chain;
    if (C.charges > this.dashChargeMax) this.dashCharges += C.charges - this.dashChargeMax; // 충전 상한이 늘면 그만큼 바로 채움
    this.dashChargeMax = C.charges;
    this.dashCharges = Math.min(this.dashCharges, C.charges);
    if (this.dashCharges >= C.charges) { this.dashChargeTimer = C.rechargeTime; return; }
    this.dashChargeTimer -= dt;
    if (this.dashChargeTimer <= 0) { this.dashCharges++; this.dashChargeTimer = C.rechargeTime; }
  }

  endDash() {
    const D = this.stats.dash;
    this.dashTimer = 0;
    this.vx = this.dashDirX * D.endSpeed;
    this.vy = this.dashDirY < 0 ? this.dashDirY * D.endSpeedY : 0; // 위로 대시했으면 상승을 조금 남긴다
  }

  // 대시 중 이동: 중력 무시, 일정 속도로 직진. 막혀서 거의 못 움직이면 종료
  updateDash(dt, world) {
    const D = this.stats.dash;
    this.dashTimer -= dt;
    this.vx = this.dashDirX * D.speed;
    this.vy = this.dashDirY * D.speed;
    const [x0, y0] = [this.x, this.y];
    moveAndCollide(this, world, dt);
    const moved = Math.hypot(this.x - x0, this.y - y0);
    if (moved < D.speed * dt * 0.3 || this.dashTimer <= 0) this.endDash();
  }

  updateGhosts(dt) {
    const D = this.stats.dash;
    for (const g of this.ghosts) g.t += dt;
    while (this.ghosts.length && this.ghosts[0].t > D.ghostLifetime) this.ghosts.shift();
    if (this.dashTimer > 0 || this.chain.zipping) {
      this.ghostTimer -= dt;
      if (this.ghostTimer <= 0) {
        this.ghosts.push({ x: this.x, y: this.y, facing: this.facing, t: 0 });
        this.ghostTimer = D.ghostInterval;
      }
    }
  }
}
