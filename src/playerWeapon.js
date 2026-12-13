import { Input } from './input.js';
import { overlaps } from './physics.js';
import { TAGS } from './data/index.js';
import { ATTACK_KEY } from './controls.js';
import { sumSpeedCuts, phaseRate } from './attackTiming.js';

// 플레이어 주 무기: 사슬 휘두르기(콤보·끝부분·분동 조율) / 검, 특수 버튼 대상 찾기, 무기 그리기.
// player.js 의 Player 에 메서드로 붙는다 (applyMixins). this 는 Player.
export class PlayerWeapon {
  // 현재 주 무기 수치: 사슬(chainWeapon) 또는 검(attack, 테스트용)
  get weapon() {
    return this.usesChainWeapon ? this.stats.chainWeapon : this.stats.attack;
  }

  // 사슬 데미지 단위 = 사슬 1타의 몸통 피해 (chainWeapon.combo[0].damage).
  // 스킬 피해 수치(내리찍기·던지기·결박·철퇴 폭풍·쳐내기·대시 내리꽂기 등)는 이 값의 배수로 데이터에 적고, 쓸 때 곱해서
  // 사슬 데미지를 바꾸면 스킬 피해도 같은 비율로 따라가게 한다
  get chainDamage() {
    return this.stats.chainWeapon.combo[0].damage * (1 + this.stats.damageBonus); // 근력 단련 증강: 공격력 % 가산
  }

  // 직접 공격(휘두르기) 피해 배율: 관성·강화 공격 + 처형 태그 3단계(처형 후 3초 안의 다음 휘두르기 +30%) + 반동 + 바람걸음 영웅 + 근력 단련.
  // 스킬 피해(내리찍기·요요 등)는 chainDamage 만 쓰고 이 배율은 곱하지 않는다
  get attackDamageMul() {
    const buffed = this.execBuffTimer > 0 || this.execBuffSwing === this.attackId;
    const recoil = this.recoilSwing === this.attackId ? 1 + this.stats.chain.recoilBonus : 1;
    const dashBonus = this.dashBonusSwing === this.attackId ? 1 + this.stats.dash.afterDashBonus : 1; // 바람걸음(영웅): 대시 후 첫 공격
    return this.inertiaDamageMul * (this.burst?.damageMul ?? 1) * recoil * dashBonus * (1 + this.stats.damageBonus) * (buffed ? 1 + TAGS.execute.buffBonus : 1);
  }

  get usesChainWeapon() {
    return this.stats.weapon === 'chain';
  }

  get step() {
    return this.altStep ?? this.weapon.combo[this.comboStep];
  }

  get attackDuration() {
    const S = this.step;
    return S.startup + S.active + S.recovery;
  }

  // 공격 시작 후 경과 시간 (공격 중이 아니면 -1)
  get attackElapsed() {
    return this.attackTimer > 0 ? this.attackDuration - this.attackTimer : -1;
  }

  get isAttackActive() {
    const S = this.step;
    const t = this.attackElapsed;
    return t >= S.startup && t < S.startup + S.active;
  }

  get inRecovery() {
    const S = this.step;
    return this.attackElapsed >= S.startup + S.active;
  }

  // 다음 콤보 타로 넘어갈 수 있는 시점인지 (회수 동작 중 chainDelay 만큼 지난 뒤)
  get canChain() {
    const S = this.step;
    return this.attackElapsed >= S.startup + S.active + S.chainDelay * (this.burst?.chainDelayMul ?? 1);
  }

  // 공격 판정 영역 (판정 프레임이 아니면 null)
  getAttackHitbox() {
    if (!this.isAttackActive) return null;
    const S = this.step;
    return {
      x: this.facing > 0 ? this.x + this.w : this.x - S.rangeWidth,
      y: this.y + this.h / 2 - S.rangeHeight / 2 + S.rangeOffsetY,
      w: S.rangeWidth,
      h: S.rangeHeight,
      damage: S.damage,
      knockbackX: S.knockbackX,
      knockbackY: S.knockbackY,
      hitstop: S.hitstop,
    };
  }

  // 공격 시작 후 t 초일 때 휘두르는 각도(도). 0 = 정면, 음수 = 위쪽
  swingAngle(t) {
    const S = this.step;
    const from = S.fromAngle, to = S.toAngle;
    const windup = from - Math.sign(to - from) * 15; // 반대쪽으로 살짝 젖혔다가 휘두름
    if (t < S.startup) return from + (windup - from) * (t / S.startup);
    if (t < S.startup + S.active) {
      const k = (t - S.startup) / S.active;
      return windup + (to - windup) * (1 - (1 - k) * (1 - k)); // 빠르게 시작해서 끝에서 감속
    }
    return to;
  }

  // 사슬이 뻗은 정도 (0~1): 준비 때 감겨 있다가 휘두르며 끝까지 뻗고, 회수하며 감긴다
  chainExtension(t) {
    const S = this.step;
    const coiled = 0.35;
    if (t < S.startup) return coiled;
    if (t < S.startup + S.active) {
      const k = (t - S.startup) / S.active;
      return coiled + (1 - coiled) * (1 - (1 - k) * (1 - k));
    }
    return Math.max(0, 1 - (t - S.startup - S.active) / S.recovery);
  }

  get chainLength() {
    return this.step.length * this.weapon.lengthMultiplier * (this.burst?.lengthMul ?? 1);
  }

  // 끝부분(분동) 판정 구간 길이 비율. 판정 배율(분동 조율)만큼 넓어진다
  get tipFractionEffective() {
    const W = this.weapon;
    return Math.min(0.9, W.tipFraction * this.tipHitMul);
  }

  // 끝부분 판정 배율: 기본 tipHitMultiplier, 관성 강화 공격(burst)은 거대 분동만큼 더 크게
  get tipHitMul() {
    return this.weapon.tipHitMultiplier * (this.burst?.tipMul ?? 1);
  }

  // 사슬 휘두르기 궤적의 점: 플레이어 앞쪽 축을 중심으로, 가로·세로 배율을 준 타원 위
  chainPoint(deg, r) {
    const W = this.weapon;
    const rad = (deg * Math.PI) / 180;
    const ox = this.x + this.w / 2 + this.facing * W.pivotForward;
    const oy = this.y + this.h / 2;
    return [ox + this.facing * Math.cos(rad) * r * W.arcScaleX, oy + Math.sin(rad) * r * W.arcScaleY * (this.burst?.arcYMul ?? 1)];
  }

  // 이번 프레임 공격이 적 e 에 맞는지. 맞으면 피해 정보, 아니면 null
  attackHitTest(e) {
    if (!this.isAttackActive) return null;
    const S = this.step;
    if (!this.usesChainWeapon) {
      const hb = this.getAttackHitbox();
      if (!overlaps(hb, e)) return null;
      return { damage: S.damage, knockbackX: S.knockbackX, knockbackY: S.knockbackY, hitstop: S.hitstop, tip: false };
    }
    // 사슬: 지난 프레임 각도 → 이번 프레임 각도 사이를 훑으며, 바깥(끝부분)부터 검사
    const W = this.weapon;
    const L = this.chainLength;
    const reach = L * this.chainExtension(this.attackElapsed);
    // 분동은 언제나 사슬 끝에 있으므로, 지금 뻗은 끝에서 tipFraction 만큼이 끝부분 판정
    const tipFrom = reach - L * this.tipFractionEffective;
    // 끝부분은 판정 배율만큼 두껍게 (분동 조율), 몸통은 기본 두께
    const pad = W.hitThickness / 2;
    const tipPad = pad * this.tipHitMul;
    const inBox = (px, py, p) => px >= e.x - p && px <= e.x + e.w + p && py >= e.y - p && py <= e.y + e.h + p;
    const a0 = this.prevSwingDeg ?? this.swingDeg, a1 = this.swingDeg;
    const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 3));
    let best = -1;
    let point = null;
    for (let i = 0; i <= n; i++) {
      const deg = a0 + ((a1 - a0) * i) / n;
      for (let r = reach; r > 8; r -= 5) {
        const [px, py] = this.chainPoint(deg, r);
        if (inBox(px, py, r >= tipFrom ? tipPad : pad)) {
          if (r > best) {
            best = r;
            point = [px, py];
          }
          break;
        }
      }
    }
    if (best < 0) return null;
    const tip = best >= tipFrom && reach >= L * W.minTipExtension;
    const B = this.burst; // 관성 강화 공격이면 피해·경직·밀림·히트스톱 보정, 방패 벗기기
    return {
      // 끝부분 피해 = 몸통 피해 + 추가 피해 × tipBonusMultiplier, × attackDamageMul(관성·강화 공격·증강). 소수 그대로
      damage: (tip ? S.damage + (S.tipDamage - S.damage) * W.tipBonusMultiplier : S.damage) * this.attackDamageMul,
      knockbackX: S.knockbackX * (B?.knockMul ?? 1),
      knockbackY: S.knockbackY * (B?.knockMul ?? 1),
      hitstop: (tip ? S.tipHitstop : S.hitstop) * (B?.hitstopMul ?? 1),
      tip,
      max: !!B,
      stun: B?.stun ?? S.stun ?? 0,
      breakShield: !!B?.breakShield,
      bind: tip ? W.tipBindTime : 0,
      chain: tip ? W.tipChainTime : 0,
      point,
    };
  }

  // burst: 관성 강화 공격(최대 관성에서 X 길게 — inertia.js). 관성을 전부 쓰고 이번 타만 강화된다
  startAttack(step, burst = false) {
    step = this.pickSpecialStep(step, burst); // 공중 마무리·순간이동 전방 강타 (airMoves.js)
    this.comboStep = step;
    this.swingBurst = burst;
    this.burst = burst ? this.buildBurst(step) : null;
    this.burstShockDone = false;
    if (burst) this.inertia = 0;
    this.swingDeg = null;
    this.prevSwingDeg = null;
    this.attackTimer = this.attackDuration;
    this.attackBufferTimer = 0;
    this.attackId++;
    if (this.recoilTimer > 0) { this.recoilSwing = this.attackId; this.recoilTimer = 0; } // 반동: 사슬 이동 직후 첫 공격
    if (this.dashBonusTimer > 0) { this.dashBonusSwing = this.attackId; this.dashBonusTimer = 0; } // 바람걸음(영웅): 대시 후 첫 공격
  }

  // 다음 공격이 콤보 몇 타인지: 콤보 유지 시간(comboWindow) 안이고 마무리 타 전이면 다음 타, 아니면 1타
  get nextComboStep() {
    return this.comboTimer > 0 && this.comboStep < this.weapon.combo.length - 1 ? this.comboStep + 1 : 0;
  }

  // 대시·사슬 이동이 공격을 끊을 때: 관성 연계(2단계)가 있으면 이동 뒤에도 콤보 단계를 이어 갈 수 있게 comboWindow 를 새로 준다
  cancelAttackForMove() {
    this.attackTimer = 0;
    const A = this.weapon;
    this.comboTimer = this.inertiaOn && A.linkEnabled && this.comboStep < A.combo.length - 1 ? A.comboWindow : 0;
  }

  // 준비·회수 구간 시간 단축 (0~cap). 타격 구간(active)과 히트스톱은 건드리지 않는다. 출처는 attackTiming.js 의 규칙으로 합산
  get attackSpeedCut() {
    return sumSpeedCuts(this.speedCutSources(), this.stats.attackSpeedCutCap);
  }

  // 공격 속도 증가 출처 목록 (각 값은 '준비·회수 시간 단축 비율'). 새 증강은 여기에 한 줄 추가
  speedCutSources() {
    return [
      this.thirstTimer > 0 ? this.stats.thirstSpeed : 0, // 갈증 증강: 처형 후 3초
      this.inertiaLinkCut, // 관성 연계 스킬: 관성이 쌓인 만큼
      this.burst?.speedCut ?? 0, // 초과 소환 2타: 빠른 연계
    ];
  }

  // 공격 입력·콤보 진행. X 키는 누를 때마다 1회 (꾹 눌러도 자동 반복 없음, OS 키 반복은 Input 이 무시). 다음 타는 최대 1회 예약
  updateAttack(dt, stunned, enemies = []) {
    const A = this.weapon;
    const lastStep = A.combo.length - 1;
    const wasAttacking = this.attackTimer > 0;
    // 준비·회수만 빨라지고, 실제 타격 구간은 그대로 흐른다
    if (this.attackTimer > 0) this.attackTimer -= dt * (this.isAttackActive ? 1 : phaseRate(this.attackSpeedCut));
    if (wasAttacking && this.attackTimer <= 0) {
      // 마무리 타 이후엔 콤보 초기화, 그 외에는 comboWindow 동안 다음 타를 이어갈 수 있다 (입력 버퍼와 별개)
      this.comboTimer = this.comboStep < lastStep ? A.comboWindow : 0;
    } else if (this.attackTimer <= 0) {
      this.comboTimer -= dt;
    }

    if (Input.wasPressed(ATTACK_KEY)) this.attackBufferTimer = A.inputBuffer;
    else this.attackBufferTimer -= dt;
    this.updateBurstInput(dt, stunned, enemies); // 최대 관성에서 X 길게 = 강화 공격 (inertia.js)
    if (stunned || this.dashTimer > 0 || this.attackBufferTimer <= 0) return;

    if (this.attackTimer > 0) {
      // 회수 동작 중 chainDelay 가 지난 뒤 입력이 있으면 남은 회수를 끊고 다음 타로
      if (this.canChain && this.comboStep < lastStep) this.startAttack(this.comboStep + 1);
    } else {
      this.startAttack(this.nextComboStep);
    }
  }

  // 특수 버튼 사슬을 쓸 수 있는 상태인지 (대기시간은 따로 본다: 내리찍기는 대기시간 무시)
  canUseSpecialChain(stunned) {
    return !stunned && !this.airDive && this.usesChainWeapon && !this.isDashing && !this.pullChain.active && !this.chain.locksPlayer && !this.flail.active;
  }

  // 사거리 안에서 가장 가까운 공중 상태 적 (내리찍기 대상)
  findAirborneTarget(enemies) {
    const R = this.stats.pullChain.slamRange;
    const cx = this.x + this.w / 2, cy = this.y + this.h / 2;
    let best = null, bestD = R;
    for (const e of enemies) {
      if (!e.airborne || e.held) continue;
      const d = Math.hypot(e.x + e.w / 2 - cx, e.y + e.h / 2 - cy);
      if (d <= bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  // 사슬 휘두르기 1타의 끝부분(분동)이 닿는 거리: 적의 가까운 쪽 끝을 둘 x (side = +1 오른쪽, -1 왼쪽)
  // 내리꽂기에 맞은 적을 여기까지 밀어내서 바로 끝부분으로 이어 칠 수 있게 한다
  tipRangeX(side, enemyWidth) {
    const W = this.stats.chainWeapon;
    const L = W.combo[0].length * W.lengthMultiplier * W.arcScaleX;
    const tipMid = L * (1 - W.tipFraction / 2); // 끝부분 구간의 가운데
    const pivotX = this.x + this.w / 2 + side * W.pivotForward;
    const nearEdge = pivotX + side * tipMid;
    return side > 0 ? nearEdge : nearEdge - enemyWidth;
  }

  // 공격 모션: 준비(반대쪽으로 젖히기) → 판정(앞쪽으로 길고 납작한 아치 궤적) → 회수(궤적이 사라짐)
  drawSword(ctx, cx, cy) {
    const t = this.attackElapsed;
    if (t < 0) return;
    const A = this.stats.attack;
    const S = this.step;
    const L = S.swordLength;
    const from = S.fromAngle, to = S.toAngle; // 각도(도). 0 = 정면, 음수 = 위쪽
    const windup = from - Math.sign(to - from) * 15;
    const ox = cx + this.facing * A.pivotForward;
    const deg = this.swingAngle(t);
    // 타원형 궤적: 가로(앞)로 늘리고 세로로 눌러서 납작한 아치를 만든다
    const at = (d, r) => {
      const rad = (d * Math.PI) / 180;
      return [ox + this.facing * Math.cos(rad) * r * A.arcScaleX, cy + Math.sin(rad) * r * A.arcScaleY];
    };

    // 초승달 궤적: 바깥 호(칼끝) ~ 안쪽 호 사이를 채운다
    const recoveryT = t - S.startup - S.active;
    const trailAlpha = t < S.startup ? 0 : recoveryT < 0 ? 0.55 : 0.55 * Math.max(0, 1 - recoveryT / (S.recovery * 0.5));
    if (trailAlpha > 0) {
      const inner = L * A.trailInner;
      const steps = 16;
      ctx.fillStyle = `rgba(255,255,255,${trailAlpha})`;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) ctx.lineTo(...at(windup + ((deg - windup) * i) / steps, L));
      for (let i = steps; i >= 0; i--) ctx.lineTo(...at(windup + ((deg - windup) * i) / steps, inner * (0.6 + 0.4 * (i / steps))));
      ctx.closePath();
      ctx.fill();
    }

    const fade = recoveryT > 0 ? Math.max(0, 1 - recoveryT / S.recovery) : 1;
    ctx.strokeStyle = `rgba(220,230,255,${fade})`;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(...at(deg, 6));
    ctx.lineTo(...at(deg, L));
    ctx.stroke();
  }

  // 사슬 휘두르기: 감긴 사슬이 채찍처럼 뻗으며 휘어지고, 끝의 분동이 궤적을 남긴다
  drawChainWhip(ctx, cam) {
    const t = this.attackElapsed;
    if (t < 0) return;
    const S = this.step;
    const from = S.fromAngle, to = S.toAngle;
    const sweep = Math.sign(to - from);
    const windup = from - sweep * 15;
    const deg = this.swingAngle(t);
    const L = this.chainLength;
    const reach = L * this.chainExtension(t);
    const at = (d, r) => {
      const [x, y] = this.chainPoint(d, r);
      return [x - cam.x, y - cam.y];
    };
    const active = t >= S.startup && t < S.startup + S.active;
    const recoveryT = t - S.startup - S.active;

    // 분동 궤적 (휘두르는 동안 + 회수 초반)
    const trailAlpha = t < S.startup ? 0 : recoveryT < 0 ? 0.5 : 0.5 * Math.max(0, 1 - recoveryT / (S.recovery * 0.4));
    if (trailAlpha > 0) {
      ctx.strokeStyle = this.swingBurst ? `rgba(255,214,102,${trailAlpha * 1.4})` : `rgba(255,255,255,${trailAlpha})`; // 강화 공격은 금빛 궤적
      ctx.lineWidth = this.swingBurst ? 8 : 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const steps = 16;
      const end = active ? deg : to;
      for (let i = 0; i <= steps; i++) ctx.lineTo(...at(windup + ((end - windup) * i) / steps, L * (0.6 + 0.4 * (i / steps))));
      ctx.stroke();
      // 끝부분 판정 구간 표시
      const tipStart = L - L * this.tipFractionEffective;
      ctx.strokeStyle = `rgba(255,204,77,${trailAlpha * 0.6})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(...at(end, tipStart));
      ctx.lineTo(...at(end, L));
      ctx.stroke();
    }

    // 사슬 몸통: 손 → 분동까지, 휘두르는 반대쪽으로 처져서 채찍처럼 휜다
    const [x0, y0] = at(deg, 4);
    const [x2, y2] = at(deg, reach);
    const lag = active ? 22 : 0;
    const [x1, y1] = at(deg - sweep * lag, reach * 0.55);
    const len = Math.max(1, Math.hypot(x2 - x0, y2 - y0));
    const n = Math.max(2, Math.floor(len / 7));
    ctx.fillStyle = '#b8c4d2';
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const bx = (1 - k) * (1 - k) * x0 + 2 * (1 - k) * k * x1 + k * k * x2;
      const by = (1 - k) * (1 - k) * y0 + 2 * (1 - k) * k * y1 + k * k * y2;
      ctx.fillRect(bx - 2, by - 2, 4, 4);
    }
    // 분동 (분동 조율이면 weightModelScale 만큼 크게)
    const ws = 10 * this.weapon.weightModelScale * (this.burst?.tipMul ?? 1);
    ctx.fillStyle = this.swingBurst ? '#c9a23a' : '#5b6573';
    ctx.fillRect(x2 - ws / 2, y2 - ws / 2, ws, ws);
    ctx.strokeStyle = '#e8eef5';
    ctx.lineWidth = 1;
    ctx.strokeRect(x2 - ws / 2 + 0.5, y2 - ws / 2 + 0.5, ws - 1, ws - 1);
  }
}
