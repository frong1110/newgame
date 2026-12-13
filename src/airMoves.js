// 공중·순간이동 전용 공격 (사슬 무기). player.js 의 Player 에 메서드로 붙는다 (applyMixins). 수치는 player.json chainWeapon.air / teleStrike
// - 공중 1·2타: 체공형 연계 (공격 중 중력 감소 = hangGravityMul)
// - 공중 3타: 앞으로 한 바퀴 돌며 내려찍는 강제 착지 마무리. 하강 중 철퇴 직접 타격, 착지 순간 작은 충격파, 하강 중엔 대시·사슬 이동·점프 취소 불가
// - 순간이동(사슬 이동) 직후 X: 일반 1타 대신 '전방 강타' (빠르고 좁고 긴 연결용 공격, 이후 일반 2타로 이어짐)
export class PlayerAir {
  // 사슬 이동 도착 (playerSlam.js onChainArrive): 전방 강타를 쓸 수 있는 시간 시작
  openTeleStrike() {
    const T = this.weapon.teleStrike;
    if (T?.enabled && this.usesChainWeapon) this.teleTimer = T.window;
  }

  // startAttack 에서 호출: 이번 타가 전용 공격인지 정하고 altStep(콤보 대신 쓰는 단계 수치)을 돌려준다
  pickSpecialStep(step, burst) {
    this.airDive = null;
    const W = this.weapon;
    if (!this.usesChainWeapon || burst) { this.altStep = null; return step; }
    if (this.teleTimer > 0 && W.teleStrike?.enabled) {
      this.teleTimer = 0;
      this.altStep = W.teleStrike;
      return 0; // 강타 뒤 다음 입력은 일반 2타
    }
    if (W.air?.enabled && !this.onGround && step === W.combo.length - 1) {
      this.altStep = W.air.finisher;
      this.airDive = { landed: false };
      return step;
    }
    this.altStep = null;
    return step;
  }

  // 공격 중 공중이면 중력 감소 (체공형 연계). 하강 중(마무리)은 속도를 직접 정하므로 1
  get airGravityMul() {
    const A = this.weapon.air;
    if (!A?.enabled || !this.usesChainWeapon || this.airDive || this.attackTimer <= 0 || this.onGround) return 1;
    return A.hangGravityMul;
  }

  // 중력 계산 직전: 마무리 하강 중 속도 지정 (준비 구간 = 제자리 정지·회전 시작, 이후 낙하)
  applyAirDive(dir) {
    if (!this.airDive) return;
    if (this.attackTimer <= 0) { this.airDive = null; return; }
    const F = this.weapon.air.finisher;
    if (this.attackElapsed < F.startup) { this.vy = 0; this.vx = 0; return; }
    this.vy = F.diveSpeed;
    this.vx = dir * F.diveMoveSpeed; // 위치 조정은 약하게
  }

  // 충돌 처리 뒤: 착지하면 타격 구간을 끝내고 충격파를 예약한다 (combat.js 가 resolveAirLanding 으로 처리)
  checkAirLanding() {
    if (!this.airDive || !this.onGround) return;
    const F = this.weapon.air.finisher;
    this.airDive = null;
    this.landShock = true;
    if (this.attackElapsed < F.startup + F.active) this.attackTimer = F.recovery; // 회수 구간으로
  }

  // 착지 충격파: 발밑 좌우 범위의 땅 위 적에게 나눠 받는 피해 (관성·태그 공명 없음)
  resolveAirLanding(enemies, effects) {
    if (!this.landShock) return;
    this.landShock = false;
    const F = this.weapon.air.finisher;
    const cx = this.x + this.w / 2, foot = this.y + this.h;
    effects?.addImpact(cx, foot - 4, F.shockRadius, 7, 0.18, 0.3);
    for (const e of enemies) {
      if (!e.alive || !e.onGround) continue;
      if (Math.abs(e.x + e.w / 2 - cx) > F.shockRadius || Math.abs(e.y + e.h - foot) > F.shockHeight) continue;
      e.takeShare(F.shockDamage * this.chainDamage);
    }
  }

  // 그리기: 마무리 중 몸이 앞으로 한 바퀴 (준비 때 시작, spinTime 안에 완료)
  get airSpinAngle() {
    if (!this.airDive || this.attackTimer <= 0) return 0;
    const F = this.weapon.air.finisher;
    return this.facing * Math.PI * 2 * Math.min(1, this.attackElapsed / (F.startup + F.spinTime));
  }
}
