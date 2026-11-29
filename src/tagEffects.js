// 태그 공명 효과 (설계안 '공용 증강 > 태그 공명'): 번개·불·얼음·구속·처형.
// 사슬 무기의 연결 지점(tags.js 이벤트)에서 단계별 효과가 확률로 터진다 (부가 지점은 확률 절반).
// 구속의 상한·시간 보너스는 bindChains.js / bindPull.js 가 tags.js 의 도우미로 읽는다.
import { TAGS } from './data/index.js';
import { Enemy } from './enemy.js';
import { onTag, tagStage } from './tags.js';
import { Status, applyShock, applyBurn, applySlow, applyFreeze, applyFlee, isFrozen } from './status.js';

const MAIN_POINTS = new Set(['tipHit', 'releaseHit', 'reflectHit']);
const center = (b) => [b.x + b.w / 2, b.y + b.h / 2];

export class TagEffects {
  constructor(player, enemies, effects, hitstop, rng = Math.random) {
    this.player = player;
    this.enemies = enemies;
    this.effects = effects;
    this.hitstop = hitstop;
    this.rng = rng;
    this.spreading = false;
    this.zones = []; // 잿더미 불길 장판 { x, y, t, tick }
    this.stormTimer = 0; // 폭풍의 눈 낙뢰 간격
    onTag((kind, payload) => this.handle(kind, payload));
    Enemy.hooks.damageMul = (e) => this.damageMul(e);
    Enemy.hooks.onDied = (e, wasBound) => this.onDied(e, wasBound);
    Status.hooks.onBurnEnd = (e, b) => this.onBurnEnd(e, b);
    Status.hooks.slowBonus = () => this.player.stats.slowBonus;
    Status.hooks.baseSlow = () => (this.player.stats.midwinter ? TAGS.aug.midwinterSlow : 0);
    Enemy.hooks.afterHit = (e, d) => this.afterHit(e, d);
    Enemy.hooks.critChance = (e) => this.critChance(e);
    Enemy.hooks.onCrit = (e) => this.effects.addTipHit(e.x + e.w / 2, e.y + e.h / 2);
  }

  get on() {
    return this.player.usesChainWeapon;
  }

  stage(tag) {
    return tagStage(this.player, tag);
  }

  update(dt) {
    if (this.player.execBuffTimer > 0) this.player.execBuffTimer -= dt;
    if (this.player.thirstTimer > 0) this.player.thirstTimer -= dt;
    this.updateZones(dt);
    if (this.player.stats.stormEye > 0) { // 폭풍의 눈: 일정 간격마다 무작위 적에게 낙뢰
      this.stormTimer += dt;
      if (this.stormTimer >= TAGS.aug.stormEyeInterval) {
        const alive = this.enemies.filter((o) => o.alive);
        if (alive.length) {
          this.stormTimer = 0;
          const o = alive[Math.floor(this.rng() * alive.length)];
          const [ox, oy] = center(o);
          this.effects.addBolt(ox, oy - 220, ox, oy);
          const dmg = TAGS.aug.stormEyeDamage * this.player.chainDamage;
          o.takeShare(dmg);
          this.lightning(o, dmg, Math.max(0, this.stage('lightning'))); // 낙뢰는 번개 공명(스턴·연쇄)을 100% 발동. 연쇄는 다시 낙뢰를 부르지 않음
        }
      }
    } else this.stormTimer = 0;
  }

  // 연결 지점 이벤트
  handle(kind, { enemy: e, damage = 0 }) {
    if (!this.on || !e) return;
    const mul = MAIN_POINTS.has(kind) ? 1 : TAGS.subPointChanceMul; // 부가 지점은 확률 절반
    if (this.player.stats.shatter > 0 && e.status.freeze > 0) this.shatter(e); // 파쇄: 빙결된 적을 공격하면 얼음이 깨짐
    this.apply(e, damage, mul);
    // 사슬 선으로 이어진 묶인 적들에게 감전·화상·빙결이 번진다 (같은 효과를 부가 확률로)
    if (!this.spreading && this.player.stats.chainWeapon.tautEnabled && e.chainTimer > 0) {
      this.spreading = true;
      for (const o of this.enemies) {
        if (o !== e && o.alive && o.chainTimer > 0) this.apply(o, damage, TAGS.subPointChanceMul);
      }
      this.spreading = false;
    }
  }

  apply(e, damage, chanceMul) {
    if (!e.alive) return;
    const st = this.player.stats;
    const roll = (stage, bonus = 0) => this.rng() < (TAGS.chance[stage] + bonus) * chanceMul;
    const L = this.stage('lightning'), F = this.stage('fire'), I = this.stage('ice'), X = this.stage('execute');
    if (L >= 2 && e.status.shock > 0) e.takeShare(damage * TAGS.lightning.stunnedBonus * (1 + st.lightningDamageBonus)); // 스턴 중인 적에게 +30%
    if (L >= 0 && e.alive && roll(L)) this.lightning(e, damage, L);
    if (F >= 0 && e.alive && roll(F, st.burnChanceBonus)) applyBurn(e, TAGS.fire.pctPerStack[F], TAGS.fire.maxStacks[F], TAGS.fire.duration + st.burnDurationBonus);
    if (I >= 0 && e.alive && roll(I)) {
      const full = applySlow(e, TAGS.ice.maxStacks[I], TAGS.ice.slowTime);
      if (st.coldConduct > 0) { // 냉기 전도: 둔화된 적 주변 적도 둔화
        const [cx, cy] = center(e);
        for (const o of this.enemies) if (o !== e && o.alive && Math.hypot(center(o)[0] - cx, center(o)[1] - cy) <= TAGS.aug.coldConductRadius) applySlow(o, TAGS.ice.maxStacks[I], TAGS.ice.slowTime);
      }
      if (I >= 1 && full) applyFreeze(e, TAGS.ice.freezeTime + st.freezeTimeBonus);
    }
    if (X >= 0 && e.alive && !e.boss && e.hp <= e.stats.maxHp * TAGS.execute.threshold[X]) this.execute(e, X);
  }

  // 번개: 감전 스턴 + 가까운 적 N명에게 연쇄 (연쇄 피해 = 맞은 피해 × chainDamageMul, 맞은 적도 스턴)
  lightning(e, damage, stage) {
    const L = TAGS.lightning;
    applyShock(e, L.stunTime[stage]);
    const [ex, ey] = center(e);
    const st = this.player.stats;
    const near = this.enemies
      .filter((o) => o !== e && o.alive)
      .map((o) => [o, Math.hypot(center(o)[0] - ex, center(o)[1] - ey)])
      .filter(([, d]) => d <= L.chainRange * (1 + st.lightningRangeBonus)) // 도체
      .sort((a, b) => a[1] - b[1])
      .slice(0, L.chainTargets + (st.shiverShock > 0 && (e.status.slowStacks > 0 || e.status.freeze > 0) ? TAGS.aug.shiverChain : 0)); // 서리 감전: 둔화·빙결된 적은 연쇄 +2
    for (const [o] of near) {
      this.effects.addBolt(ex, ey, ...center(o));
      o.takeShare(damage * L.chainDamageMul * (1 + st.lightningDamageBonus)); // 전류
      applyShock(o, L.stunTime[stage]);
    }
  }

  // 처형: 체력이 기준 이하인 적을 즉사. 2단계부터 주변 적 도주, 3단계는 다음 공격 강화
  execute(e, stage) {
    const X = TAGS.execute;
    const [ex, ey] = center(e);
    e.takeShare(e.hp);
    this.effects.addImpact(ex, ey, 40, 3, 0.1, 0.25);
    if (this.player.stats.chainExecute > 0) { // 연쇄 처형: 처형으로 죽은 적 주변 적의 체력이 깎임
      for (const o of this.enemies) {
        if (o !== e && o.alive && Math.hypot(center(o)[0] - ex, center(o)[1] - ey) <= TAGS.aug.chainExecuteRadius) o.takeShare(o.stats.maxHp * TAGS.aug.chainExecutePct * (o.boss ? TAGS.bossPercentMul : 1));
      }
    }
    if (stage >= 1) {
      for (const o of this.enemies) {
        if (o !== e && o.alive && Math.hypot(center(o)[0] - ex, center(o)[1] - ey) <= X.fleeRadius) applyFlee(o, ex, X.fleeTime);
      }
    }
    if (stage >= 2) this.player.execBuffTimer = X.buffTime;
    if (this.player.stats.thirstSpeed > 0) this.player.thirstTimer = X.thirstTime; // 갈증
  }

  // 치명타 확률 (정전기: 스턴 / 동상: 둔화 / 끝맺음: 체력 25% 이하). 치명타 배율은 player.json critMul
  critChance(e) {
    const st = this.player.stats;
    let c = 0;
    if (e.status.shock > 0) c += st.staticCrit;
    if (e.status.slowStacks > 0) c += st.frostCrit;
    if (e.hp <= e.stats.maxHp * TAGS.execute.finisherHpRatio) c += st.finisherCrit;
    return c;
  }

  damageMul(e) {
    const st = this.player.stats;
    let m = 1;
    if (e.hp <= e.stats.maxHp * TAGS.execute.huntHpRatio) m += st.huntDamageBonus; // 사냥꾼의 촉
    if (e.status.burn) m += st.burnDamageBonus; // 연료
    if (st.purify > 0) m += Math.min(TAGS.aug.purifyMax, TAGS.aug.purifyPerBurn * this.enemies.filter((o) => o.alive && o.status.burn).length); // 정화의 불꽃
    if (st.midwinter > 0) m += TAGS.aug.midwinterDamage; // 한겨울: 둔화된 적이 받는 피해
    if (!this.on) return m;
    if (this.stage('ice') >= 1 && isFrozen(e)) m += TAGS.ice.freezeDamageBonus;
    if (this.stage('bind') >= 1 && e.chainTimer > 0) m += TAGS.bind.boundDamageBonus;
    return m;
  }

  // 죽는 순간: 스턴 중 처치 → 번개 폭발(5개), 빙결 중 처치 → 얼음 파편(5개)
  onDied(e, wasBound = false) {
    if (!this.on) return;
    const [ex, ey] = center(e);
    const st = this.player.stats;
    if (e.status.burn && st.cinder > 0) this.zones.push({ x: ex, y: ey, t: TAGS.aug.cinderTime, tick: TAGS.aug.cinderTick }); // 잿더미: 불길 장판
    if (wasBound && st.chainFirework > 0) { // 사슬 폭죽: 묶인 적이 죽으면 폭발
      for (const o of this.enemies) if (o !== e && o.alive && Math.hypot(center(o)[0] - ex, center(o)[1] - ey) <= TAGS.aug.fireworkRadius) o.takeShare(TAGS.aug.fireworkDamage * this.player.chainDamage);
      this.effects.addImpact(ex, ey, TAGS.aug.fireworkRadius, 4, 0.12, 0.3);
    }
    const around = (r) => this.enemies.filter((o) => o.alive && Math.hypot(center(o)[0] - ex, center(o)[1] - ey) <= r);
    if (this.stage('lightning') >= 2 && e.status.shock > 0) {
      for (const o of around(TAGS.lightning.burstRadius)) o.takeShare(TAGS.lightning.burstDamage * this.player.chainDamage * (1 + this.player.stats.lightningDamageBonus));
      this.effects.addImpact(ex, ey, TAGS.lightning.burstRadius, 5, 0.15, 0.3);
    }
    if (this.stage('ice') >= 2 && e.status.freeze > 0) {
      for (const o of around(TAGS.ice.shardRadius)) {
        o.takeShare(TAGS.ice.shardDamage * this.player.chainDamage);
        applySlow(o, TAGS.ice.maxStacks[2], TAGS.ice.slowTime);
      }
      this.effects.addImpact(ex, ey, TAGS.ice.shardRadius, 4, 0.12, 0.3);
    }
  }

  // 파쇄: 얼음이 깨져 빙결이 풀리고 주변(자신 포함)에 범위 피해
  shatter(e) {
    const [ex, ey] = center(e);
    e.status.freeze = 0;
    e.status.ctrlImmune = TAGS.controlResistTime;
    for (const o of this.enemies) {
      if (o.alive && Math.hypot(center(o)[0] - ex, center(o)[1] - ey) <= TAGS.aug.shatterRadius) o.takeShare(TAGS.aug.shatterDamage * this.player.chainDamage);
    }
    this.effects.addImpact(ex, ey, TAGS.aug.shatterRadius, 4, 0.12, 0.3);
  }

  // 죄수의 연대: 묶인 적이 받은 피해의 일부를 다른 묶인 적도 받는다
  afterHit(e, damage) {
    if (this.player.stats.solidarity <= 0 || e.chainTimer <= 0) return;
    for (const o of this.enemies) if (o !== e && o.alive && o.chainTimer > 0) o.takeShare(damage * TAGS.aug.solidarityShare);
  }

  // 잿더미 불길 장판: 안의 적에게 최대 체력 비례 지속 피해
  updateZones(dt) {
    const A = TAGS.aug;
    for (const z of this.zones) {
      z.t -= dt;
      z.tick -= dt;
      if (z.tick > 0) continue;
      z.tick += A.cinderTick;
      for (const o of this.enemies) {
        if (o.alive && Math.hypot(center(o)[0] - z.x, center(o)[1] - z.y) <= A.cinderRadius) o.takeShare(o.stats.maxHp * A.cinderPctPerSec * A.cinderTick * (o.boss ? TAGS.bossPercentMul : 1));
      }
    }
    this.zones = this.zones.filter((z) => z.t > 0);
  }

  reset() {
    this.zones = [];
    this.stormTimer = 0;
  }

  draw(ctx, cam) {
    for (const z of this.zones) {
      ctx.globalAlpha = Math.min(0.5, z.t * 0.4);
      ctx.fillStyle = '#ff8a3d';
      ctx.beginPath();
      ctx.ellipse(z.x - cam.x, z.y - cam.y + 16, TAGS.aug.cinderRadius, TAGS.aug.cinderRadius * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 화상이 끝나면 폭발(5개): 주변 적에게 최대 체력 비례 피해 (보스는 절반)
  onBurnEnd(e, b) {
    if (!this.on || this.stage('fire') < 2) return;
    const [ex, ey] = center(e);
    for (const o of this.enemies) {
      if (o === e || !o.alive || Math.hypot(center(o)[0] - ex, center(o)[1] - ey) > TAGS.fire.burstRadius) continue;
      o.takeShare(o.stats.maxHp * TAGS.fire.burstPctPerStack * b.stacks * (o.boss ? TAGS.bossPercentMul : 1));
    }
    this.effects.addImpact(ex, ey, TAGS.fire.burstRadius, 4, 0.12, 0.3);
  }
}
