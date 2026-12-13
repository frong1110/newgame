import { Input } from './input.js';
import { ATTACK_KEY } from './controls.js';

// 사슬 무기 분동 갈래: 관성 (설계안 '분동 갈래: 관성 규칙'). player.js 의 Player 에 메서드로 붙는다 (applyMixins).
//   1단계 관성 축적(cw_inertia): 직접 적중으로 관성 0~inertiaMax (일반 +gainNormal, 끝부분 +gainTip, 공격 1회당 1번). 관성 1당 직접 공격 피해 +inertiaDamage.
//     최대 관성에서 X 를 새로 길게(burstHoldTime) 누르면 관성을 전부 쓰고 이번 콤보 타를 강화(burst). X 탭은 일반 공격이고 관성 유지.
//   2단계 관성 연계(cw_inertia_link): 관성이 높을수록 준비·회수 시간 단축 (최대 linkMaxCut, playerWeapon.js speedCutSources). 콤보 단계는 사슬 이동 중에도 유지.
//   3단계 초과 소환(cw_overdrive): 강화 공격이 콤보 타마다 특수 효과(overdrive[타]). 최대 관성을 유지하는 동안은 빠른 연격(overdriveHoldCut).
// 관성은 방을 옮기면 0 (resetInertia), 피격·이동·사슬 이동에서는 유지. 2차 피해(충격파·태그·지속)로는 쌓이지 않는다 — 직접 공격(combat.js 의 attackHitTest 루프)만 gainInertia 호출.
export class PlayerInertia {
  get inertiaOn() {
    return this.usesChainWeapon && this.weapon.inertiaEnabled;
  }

  get inertiaMaxed() {
    return this.inertiaOn && this.inertia >= this.weapon.inertiaMax;
  }

  // 관성 1당 직접 공격 피해 배율
  get inertiaDamageMul() {
    return this.inertiaOn ? 1 + this.inertia * this.weapon.inertiaDamage : 1;
  }

  // 관성 연계: 관성 비율만큼 준비·회수 시간 단축. 3단계는 최대 관성 유지 중 추가 단축
  get inertiaLinkCut() {
    if (!this.inertiaOn) return 0;
    const W = this.weapon;
    let cut = W.linkEnabled ? W.linkMaxCut * (this.inertia / W.inertiaMax) : 0;
    if (W.overdriveEnabled && this.inertiaMaxed) cut += W.overdriveHoldCut;
    return cut;
  }

  // 직접 공격이 적을 맞혔을 때 (방패에 막힌 타격·무적 적·강화 공격 자신은 쌓지 않는다). 한 번의 공격은 한 번만 쌓는다
  gainInertia(tip, e) {
    if (!this.inertiaOn || this.swingBurst || this.inertiaGainId === this.attackId) return;
    if (e.blocked || e.invincibleTimer > 0) return;
    const W = this.weapon;
    this.inertiaGainId = this.attackId;
    this.inertia = Math.min(W.inertiaMax, this.inertia + (tip ? W.inertiaGainTip : W.inertiaGainNormal));
  }

  resetInertia() {
    this.inertia = 0;
    this.inertiaHold = null;
    this.inertiaGainId = -1;
  }

  // 강화 공격 수치 = 기본 burst + (3단계) overdrive[타] 의 보정. 곱셈 항목은 곱하고 나머지는 덮어쓴다
  buildBurst(step) {
    const W = this.weapon;
    const b = { ...W.burst };
    if (W.overdriveEnabled) {
      const o = W.overdrive[step] ?? {};
      for (const k of Object.keys(o)) b[k] = MUL_KEYS.has(k) ? (b[k] ?? 1) * o[k] : o[k];
    }
    return b;
  }

  // 최대 관성에서 X 를 새로 눌렀을 때만 길게 누름을 잰다 (눌러 둔 채 최대에 도달해도 방출하지 않는다).
  // 일반 공격은 누른 즉시 시작하므로 지연되지 않는다 — 길게 눌러 burstHoldTime 이 되면 그 시점에 강화 공격으로 바꿔 쓴다
  // (그 사이 일반 타가 이미 나갔을 수 있다: 준비 구간(0.07~0.12초)이 홀드 판정(0.2초)보다 짧아 타격 전에는 구분할 수 없음)
  updateBurstInput(dt, stunned, enemies) {
    if (!this.inertiaOn) { this.inertiaHold = null; return; }
    if (Input.wasPressed(ATTACK_KEY)) this.inertiaHold = this.inertiaMaxed ? { t: 0, attackId: this.attackId } : null;
    const h = this.inertiaHold;
    if (!h) return;
    if (stunned || this.dashTimer > 0 || !Input.isDown(ATTACK_KEY)) { this.inertiaHold = null; return; }
    h.t += dt;
    if (h.t < this.weapon.burstHoldTime || !this.inertiaMaxed) return;
    this.inertiaHold = null;
    // 이 입력으로 이미 시작된 타가 있으면 그 타를 강화, 아직 못 시작했으면(앞 타 회수 중) 다음 타를 강화
    const step = this.attackId > h.attackId ? this.comboStep : this.nextComboStep;
    this.attackBufferTimer = 0;
    this.startAttack(step, true);
  }

  // 투사체 쳐내기는 분동 개편으로 없어짐. projectiles.js 가 호출하는 자리만 남겨 둔다 (반사 투사체 코드는 증강·특수 효과용으로 보존)
  tryDeflect() {
    return false;
  }

  // 초과 소환 3타: 타격 구간이 시작될 때 앞쪽 땅에 충격파 (나눠 받는 피해 — 관성·태그 공명을 일으키지 않음)
  resolveBurstShock(enemies, effects) {
    const B = this.burst;
    if (!B?.shockDamage || this.burstShockDone || !this.isAttackActive) return;
    this.burstShockDone = true;
    const cx = this.x + this.w / 2, foot = this.y + this.h;
    const px = cx + this.facing * B.shockReach;
    effects?.addImpact(px, foot - 4, B.shockRadius, 7, 0.18, 0.3);
    for (const e of enemies) {
      if (!e.alive || !e.onGround) continue;
      if (Math.abs(e.x + e.w / 2 - px) > B.shockRadius || Math.abs(e.y + e.h - foot) > B.shockHeight) continue;
      e.takeShare(B.shockDamage * this.chainDamage);
    }
  }
}

const MUL_KEYS = new Set(['lengthMul', 'tipMul', 'arcYMul', 'knockMul', 'hitstopMul', 'damageMul', 'chainDelayMul']);
