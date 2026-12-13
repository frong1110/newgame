// 플레이어: 생성·리스폰, 매 프레임 업데이트(입력 → 대시/사슬/공격/이동/점프), 피격, 그리기.
// 기능별 메서드는 다른 파일에 있고 아래 applyMixins 로 붙는다:
//   playerWeapon.js (휘두르기·검·분동 조율·특수 대상), playerDash.js (대시·조준·잔상), playerSlam.js (내리꽂기),
//   inertia.js (분동 갈래: 관성 축적·연계·초과 소환)
import { PLAYER, GAME } from './data/index.js';
import { Input } from './input.js';
import { moveAndCollide, approach, oneWayTopUnder } from './physics.js';
import { Chain } from './chain.js';
import { ATTACK_KEY, SPECIAL_KEY, DASH_KEYS } from './controls.js';
import { applyMixins } from './mixin.js';
import { PlayerWeapon } from './playerWeapon.js';
import { PlayerDash } from './playerDash.js';
import { PlayerSlam } from './playerSlam.js';
import { PlayerAir } from './airMoves.js';
import { PlayerInertia } from './inertia.js';
import { FlailStorm } from './flailStorm.js';

export class Player {
  constructor(x, y, stats = PLAYER) {
    // 스킬로 바뀐 수치를 쓰기 위해 PLAYER 대신 this.stats 를 읽는다
    this.stats = stats;
    this.roomHeals = 0; // 이 방에서 흡혈로 회복한 횟수 (방이 바뀌면 0)
    this.hp = stats.maxHp; // 체력 (처치 시 회복 증강 '흡혈'과 연결. 피격 피해는 hurt.damage, 사망·게임오버는 아직 없음)
    this.w = PLAYER.width;
    this.h = PLAYER.height;
    this.attackId = 0; // 공격할 때마다 증가. 적이 같은 공격에 중복으로 맞지 않게 하는 용도
    this.chain = new Chain('chain', 'dashCooldownTimer'); // 대시 트리의 사슬 스킬
    this.pullChain = new Chain('pullChain', 'specialCooldownTimer'); // 사슬 무기 특수 버튼: 당기기
    this.inertia = 0; // 분동 갈래 관성 (방을 옮기면 0. 낙사 리스폰·피격에는 유지)
    this.inertiaGainId = -1; // 관성을 쌓은 마지막 공격 id (공격당 1회)
    this.flail = new FlailStorm(); // 투척 3단계 철퇴 폭풍 (당기기 길게 누르기)
    this.respawn(x, y);
  }

  respawn(x, y) {
    this.x = x + (GAME.tileSize - this.w) / 2;
    this.y = y + (GAME.tileSize - this.h);
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.jumpsUsed = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.facing = 1;
    this.squash = 0; // 점프/착지 연출용
    this.attackTimer = 0; // 남은 공격 시간 (0이면 공격 중 아님)
    this.comboStep = 0; // 현재(또는 마지막) 콤보 단계 인덱스
    this.comboTimer = 0; // 공격이 끝난 뒤 다음 타를 이어갈 수 있는 남은 시간
    this.attackBufferTimer = 0; // 미리 누른 공격 입력을 기억하는 시간
    this.dashTimer = 0; // 남은 대시 시간 (0보다 크면 대시 중)
    this.dashDirX = 1; // 대시 방향 (단위 벡터)
    this.dashDirY = 0;
    if (this.chain) this.chain.cancel();
    if (this.pullChain) this.pullChain.cancel();
    if (this.flail) this.flail.cancel();
    this.specialCooldownTimer = 0;
    this.slamReadyTimer = 0; // 내리꽂기를 쓸 수 있는 남은 시간 (사슬 이동 직후)
    this.slamState = null; // null | 'dive' | 'recover'
    this.slamTimer = 0;
    this.slamImpact = null; // 분동이 땅에 닿는 순간 main.js 가 가져가 처리하는 충격파 정보
    this.slamWeight = null; // 내리꽂는 분동 위치 [x, y]
    this.slamCount = 0;
    this.swingDeg = null; // 이번 프레임 휘두르기 각도 (사슬 판정용)
    this.prevSwingDeg = null;
    this.swingBurst = false; // 이번 휘두르기가 관성 강화 공격인지 (inertia.js)
    this.burst = null; // 강화 공격 수치 (buildBurst)
    this.burstShockDone = false;
    this.inertiaHold = null; // 최대 관성에서 X 를 새로 누른 뒤 길게 누름을 재는 중 { t, attackId }
    this.execBuffTimer = 0; // 처형 태그 3단계: 다음 공격 강화 남은 시간
    this.thirstTimer = 0; // 갈증 증강: 처형 후 공격 속도 증가 남은 시간
    this.execBuffSwing = -1; // 강화가 적용 중인 휘두르기 id
    this.hunterTimer = 0; // 천장 사냥꾼(이동 갈래 3단계): 사슬 이동 뒤 착지 충격파가 남아 있는 시간
    this.dashCharges = 1; // 사슬 대시 충전 수 (chain.charges 까지, chain.rechargeTime 마다 1개 충전)
    this.dashChargeMax = 1;
    this.dashChargeTimer = 0;
    this.dashBonusTimer = 0; // 바람걸음(영웅): 대시 후 첫 공격 강화 남은 시간
    this.dashBonusSwing = -1;
    this.teleTimer = 0; // 순간이동 직후 전방 강타 가능 시간 (airMoves.js)
    this.airDive = null; // 공중 3타(내려찍기) 하강 상태
    this.altStep = null; // 콤보 대신 쓰는 전용 공격 수치
    this.landShock = false;
    this.recoilTimer = 0; // 반동(이동 갈래 2단계): 사슬 이동 직후 첫 공격 강화 남은 시간
    this.recoilSwing = -1; // 강화가 적용 중인 휘두르기 id
    this.dashCooldownTimer = 0;
    this.dodgeTimer = 0; // 대시 무적 (대시 직후 약간 더 유지)
    this.airDashesUsed = 0;
    this.ghosts = []; // 대시 잔상
    this.ghostTimer = 0;
    this.stunTimer = 0;
    this.invincibleTimer = 0;
  }

  update(dt, world, enemies = []) {
    const C = this.stats;
    const stunned = this.stunTimer > 0;
    this.stunTimer -= dt;
    this.invincibleTimer -= dt;
    this.dodgeTimer -= dt;
    this.recoilTimer -= dt;
    this.teleTimer -= dt;
    this.dashBonusTimer -= dt;
    this.hunterTimer -= dt;
    this.updateDashCharges(dt);
    this.dashCooldownTimer -= dt;
    this.specialCooldownTimer -= dt;
    this.slamReadyTimer -= dt;
    if (this.onGround) this.airDashesUsed = 0;
    this.updateGhosts(dt);

    // --- 대시 / 사슬 ---
    const inputDir = stunned ? 0 : (Input.isDown('ArrowRight') ? 1 : 0) - (Input.isDown('ArrowLeft') ? 1 : 0);
    const inputY = stunned ? 0 : (Input.isDown('ArrowDown') ? 1 : 0) - (Input.isDown('ArrowUp') ? 1 : 0);
    if (DASH_KEYS.some((k) => Input.wasPressed(k)) && !stunned) {
      if (this.airDive) {
        // 공중 마무리 하강 중에는 순간이동(대시·사슬 이동) 취소 불가
      } else if (this.chain.hooked) {
        // 사슬을 걸어 둔 상태에서 다시 누르면 발동 (공격 캔슬)
        this.cancelAttackForMove();
        this.chain.trigger(this);
      } else if (this.canDash(stunned)) this.useDash(inputDir, inputY);
    }
    // --- 특수 버튼: 사슬 당기기 (사슬 무기일 때). ↑↓ 로 위아래·대각선 조준 ---
    this.holdingUp = !stunned && Input.isDown('ArrowUp'); // 요요 투척: 당기는 동안 ↑ 면 띄우기
    this.holdingForward = !stunned && Input.isDown(this.facing > 0 ? 'ArrowRight' : 'ArrowLeft'); // 요요 투척: 앞 + 당기기
    // 결박 갈래: 묶인 적이 2명 이상이면 C 가 당기기 대신 끌어모으기 (팽팽한 줄: 충돌, 사슬 감옥: 폭발)
    if (Input.wasPressed(SPECIAL_KEY) && this.canUseSpecialChain(stunned) && this.specialCooldownTimer <= 0 && this.bindPull?.tryStart()) {
      this.attackTimer = 0;
      this.comboTimer = 0;
      this.specialCooldownTimer = this.stats.chainWeapon.bindPullCooldown;
    } else if (Input.wasPressed(SPECIAL_KEY) && this.canUseSpecialChain(stunned)) {
      // 내리찍기: 공중 상태 적이 사거리 안에 있으면 그 적을 노린다 (대기시간 무시 → 띄운 직후 바로 이어짐)
      const airTarget = this.stats.pullChain.slamAirborne ? this.findAirborneTarget(enemies) : null;
      if (airTarget || this.specialCooldownTimer <= 0) {
        this.attackTimer = 0;
        this.comboTimer = 0;
        if (airTarget) {
          this.facing = Math.sign(airTarget.x + airTarget.w / 2 - (this.x + this.w / 2)) || this.facing;
          this.pullChain.startSlam(this, airTarget);
        } else if (this.stats.pullChain.stormEnabled) {
          this.flail.press(inputDir, inputY); // 철퇴 폭풍: 탭 = 당기기, 길게 누르면 회전 (flailStorm.js 가 가름)
        } else this.beginPull(inputDir, inputY);
      }
    }
    this.flail.update(dt, this, world, enemies, stunned);
    if (this.chain.active) this.chain.update(dt, this, world, enemies);
    if (this.pullChain.active) this.pullChain.update(dt, this, world, enemies);
    // 내리꽂기: 사슬 이동 직후 공격 키 (이동 중에 미리 누른 것도 인정)
    let slamStartedNow = false;
    if (
      this.slamReadyTimer > 0 && !this.slamState && !this.chain.locksPlayer && !stunned &&
      (Input.wasPressed(ATTACK_KEY) || this.attackBufferTimer > 0)
    ) {
      this.startSlam();
      slamStartedNow = true;
    }
    if (this.slamState) this.updateSlam(dt, world);
    if (this.isDashing) {
      if (this.dashTimer > 0) this.updateDash(dt, world);
      // 대시 중 눌린 점프·공격은 버퍼에 남겨서 대시가 끝나면 이어지게
      if (Input.wasPressed('Space')) this.jumpBufferTimer = C.jumpBuffer;
      // 내리꽂기를 시작시킨 바로 그 입력은 버퍼에 남기지 않는다 (남기면 내리꽂기가 끝난 직후 일반 휘두르기가 자동으로 한 번 더 나감)
      if (Input.wasPressed(ATTACK_KEY) && !slamStartedNow) this.attackBufferTimer = this.weapon.inputBuffer;
      return;
    }

    // --- 공격 ---
    this.updateAttack(dt, stunned, enemies);
    const attacking = this.attackTimer > 0;
    if (attacking) {
      // 사슬 판정은 지난 프레임 → 이번 프레임 각도 사이를 훑는다
      const deg = this.swingAngle(this.attackElapsed);
      this.prevSwingDeg = this.swingDeg ?? deg;
      this.swingDeg = deg;
    }
    const lunging = attacking && this.attackElapsed < this.step.lungeTime;

    // --- 좌우 이동 ---
    const dir = inputDir;
    if (dir !== 0 && !attacking) this.facing = dir; // 공격 중에는 방향 고정
    const maxSpeed = C.moveSpeed * (attacking && this.onGround ? this.weapon.moveSpeedMultiplier : 1);
    const accel = this.onGround ? C.groundAccel : C.airAccel;
    const decel = this.onGround ? C.groundDecel : C.airDecel;
    if (stunned) {
      // 넉백 중에는 조작 불가, 공중 감속만
      this.vx = approach(this.vx, 0, C.airDecel * dt);
    } else if (lunging) {
      // 공격하면서 앞으로 살짝 내딛기
      this.vx = this.facing * this.step.lungeSpeed * (this.onGround ? 1 : this.weapon.airLungeMultiplier);
    } else if (dir !== 0) {
      this.vx = approach(this.vx, dir * maxSpeed, accel * dt);
    } else {
      this.vx = approach(this.vx, 0, decel * dt);
    }

    // --- 점프 (코요테 타임 + 점프 버퍼 + 2단 점프) ---
    if (this.onGround) {
      this.coyoteTimer = C.coyoteTime;
      this.jumpsUsed = 0;
    } else {
      this.coyoteTimer -= dt;
      // 점프 없이 발판에서 떨어졌다면 코요테 시간 이후엔 1단 점프를 쓴 것으로 처리
      if (this.coyoteTimer <= 0 && this.jumpsUsed === 0) this.jumpsUsed = 1;
    }

    // ↓ + 점프: 한 방향 발판 위에서 그 발판을 통과해 내려간다 (발이 발판 아래로 내려갈 때까지만 충돌을 끔)
    const dropped = Input.wasPressed('Space') && Input.isDown('ArrowDown') && !stunned && this.onGround && this.dropThrough(world);
    if (dropped) this.jumpBufferTimer = 0;
    else if (Input.wasPressed('Space')) this.jumpBufferTimer = C.jumpBuffer;
    else this.jumpBufferTimer -= dt;

    if (this.jumpBufferTimer > 0 && !stunned && !this.airDive) {
      const canGroundJump = this.coyoteTimer > 0 && this.jumpsUsed === 0;
      const canAirJump = !canGroundJump && this.jumpsUsed < C.maxJumps;
      if (canGroundJump) {
        this.vy = -C.jumpSpeed;
        this.jumpsUsed = 1;
        this.jumpBufferTimer = 0;
        this.coyoteTimer = 0;
        this.squash = -C.jumpStretch;
      } else if (canAirJump && Input.wasPressed('Space')) {
        // 공중 점프는 "이번 프레임에 누른 경우"에만 (버퍼로 자동 소모되지 않게)
        this.vy = -C.doubleJumpSpeed;
        this.jumpsUsed++;
        this.jumpBufferTimer = 0;
        this.squash = -C.jumpStretch;
        this.spawnPuff = true;
      }
    }

    // 스페이스를 일찍 떼면 낮게 점프
    if (Input.wasReleased('Space') && this.vy < 0 && !stunned) this.vy *= C.jumpCut;

    // --- 중력 + 충돌 ---
    this.vy = Math.min(this.vy + C.gravity * this.airGravityMul * dt, C.maxFallSpeed);
    this.applyAirDive(dir); // 공중 마무리: 하강 속도·위치 조정 제한
    const wasOnGround = this.onGround;
    moveAndCollide(this, world, dt);
    this.checkAirLanding();
    if (this.onGround && !wasOnGround) {
      this.squash = C.landSquash;
      if (this.hunterTimer > 0) this.hunterLanding(); // 천장 사냥꾼: 사슬 이동 뒤 착지하면 범위 공격
    }

    this.squash = approach(this.squash, 0, C.squashRecovery * dt);
  }

  // 사슬 당기기 시작. 회전 투척이 있으면 ↑ 는 조준이 아니라 '띄우기' 입력: 사슬은 좌우로만 던지고, ↑ 를 기억해 둔다
  beginPull(inputDir, inputY) {
    const throwSkill = this.stats.pullChain.onPullArrive === 'throw';
    const [dx, dy] = this.aim(inputDir, inputY, !throwSkill);
    if (dx !== 0) this.facing = Math.sign(dx);
    this.pullChain.start(this, dx, dy);
    if (throwSkill) {
      this.pullChain.launchWanted = this.holdingUp;
      this.pullChain.forwardWanted = inputDir !== 0; // 앞(바라보는 쪽 포함 좌우) 입력으로 시작한 당기기는 요요 투척
    }
  }

  // 적과 부딪혔을 때. fromDir: 적 → 플레이어 방향 (+1 / -1)
  dropThrough(world) {
    const top = oneWayTopUnder(this, world);
    if (top === null) return false;
    this.dropTop = top;
    this.vy = this.stats.dropThroughSpeed;
    this.onGround = false;
    this.coyoteTimer = 0;
    return true;
  }

  // 적을 처치했을 때 (Enemy.die 가 부른다): 흡혈 증강 — 일반 몬스터 처치 시 healChance 확률로 체력 healOnKill 회복,
  // 방(맵)마다 최대 healRoomCap 번, 졸개·소환물(enemy.stats.minion)은 제외 (설계안 '흡혈')
  onKill(enemy, wasBound = false) {
    const s = this.stats;
    if (wasBound && s.captorCut > 0) { // 포획자: 묶인 적 처치 시 당기기·대시 재사용 대기 감소
      this.specialCooldownTimer = Math.max(0, this.specialCooldownTimer - s.captorCut);
      this.dashCooldownTimer = Math.max(0, this.dashCooldownTimer - s.captorCut);
    }
    if (s.healOnKill <= 0 || enemy?.stats?.minion || this.roomHeals >= s.healRoomCap) return;
    if (Math.random() >= s.healChance) return;
    this.roomHeals++;
    this.hp = Math.min(s.maxHp, this.hp + s.healOnKill);
  }

  hurt(fromDir, damage = this.stats.hurt.damage) {
    if (this.isInvincible) return false; // 피격 무적 또는 대시 회피 중
    const H = this.stats.hurt;
    this.vx = fromDir * H.knockbackX;
    this.vy = -H.knockbackY;
    this.stunTimer = H.stunTime;
    this.invincibleTimer = H.invincibleTime;
    this.hp = Math.max(0, this.hp - (damage ?? 0));
    this.attackTimer = 0;
    this.comboTimer = 0;
    this.attackBufferTimer = 0;
    this.dashTimer = 0;
    this.chain.cancel();
    this.pullChain.cancel();
    this.flail.cancel();
    this.slamState = null;
    this.slamReadyTimer = 0;
    return true;
  }

  draw(ctx, cam) {
    this.chain.draw(ctx, cam, this);
    this.pullChain.draw(ctx, cam, this);
    this.flail.draw(ctx, cam, this);
    this.drawSlamChain(ctx, cam);
    // 대시 잔상
    const D = this.stats.dash;
    for (const g of this.ghosts) {
      ctx.fillStyle = `rgba(120,220,255,${0.45 * (1 - g.t / D.ghostLifetime)})`;
      ctx.fillRect(g.x - cam.x, g.y - cam.y, this.w, this.h);
    }

    // 무적 시간 동안 깜빡임
    if (this.invincibleTimer > 0 && Math.floor(this.invincibleTimer / this.stats.hurt.blinkInterval) % 2 === 0) return;

    // squash > 0: 납작, < 0: 길쭉
    const sx = 1 + this.squash;
    const sy = 1 - this.squash;
    const w = this.w * sx;
    const h = this.h * sy;
    const px = this.x + this.w / 2 - cam.x;
    const py = this.y + this.h - cam.y; // 발 기준

    const spin = this.airSpinAngle; // 공중 마무리: 몸 전체가 앞으로 한 바퀴
    if (spin) { ctx.save(); ctx.translate(px, py - h / 2); ctx.rotate(spin); ctx.translate(-px, -(py - h / 2)); }
    if (this.usesChainWeapon) this.drawChainWhip(ctx, cam);
    else this.drawSword(ctx, px, py - h / 2);

    if (this.slamReadyTimer > 0) {
      // 내리꽂기 가능 표시: 머리 위 아래쪽 화살표
      ctx.fillStyle = '#ffcc4d';
      ctx.beginPath();
      ctx.moveTo(px - 7, py - h - 16);
      ctx.lineTo(px + 7, py - h - 16);
      ctx.lineTo(px, py - h - 7);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = this.stunTimer > 0 ? '#ff8a65' : this.dodgeTimer > 0 ? '#bff3ff' : '#ffcc4d';
    ctx.fillRect(px - w / 2, py - h, w, h);
    // 눈 (바라보는 방향 표시)
    ctx.fillStyle = '#222';
    const eyeX = px + this.facing * w * 0.18;
    ctx.fillRect(eyeX - 2, py - h * 0.72, 4, 6);
    ctx.fillRect(eyeX + this.facing * 7 - 2, py - h * 0.72, 4, 6);
    if (spin) ctx.restore();
  }
}

applyMixins(Player, PlayerWeapon, PlayerDash, PlayerSlam, PlayerInertia, PlayerAir);
