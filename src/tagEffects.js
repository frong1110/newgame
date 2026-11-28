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
    onTag((kind, payload) => this.handle(kind, payload));
    Enemy.hooks.damageMul = (e) => this.damageMul(e);
    Enemy.hooks.onDied = (e) => this.onDied(e);
    Status.hooks.onBurnEnd = (e, b) => this.onBurnEnd(e, b);
    Status.hooks.slowBonus = () => this.player.stats.slowBonus;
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
  }

  // 연결 지점 이벤트
  handle(kind, { enemy: e, damage = 0 }) {
    if (!this.on || !e) return;
    const mul = MAIN_POINTS.has(kind) ? 1 : TAGS.subPointChanceMul; // 부가 지점은 확률 절반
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
      .slice(0, L.chainTargets + st.lightningChainBonus); // 전류(영웅) 연쇄 +1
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
    if (!this.on) return m;
    if (this.stage('ice') >= 1 && isFrozen(e)) m += TAGS.ice.freezeDamageBonus;
    if (this.stage('bind') >= 1 && e.chainTimer > 0) m += TAGS.bind.boundDamageBonus;
    return m;
  }

  // 죽는 순간: 스턴 중 처치 → 번개 폭발(5개), 빙결 중 처치 → 얼음 파편(5개)
  onDied(e) {
    if (!this.on) return;
    const [ex, ey] = center(e);
    if (e.status.burn && this.player.stats.burnSpread > 0) this.spreadBurn(e); // 장작(영웅): 화상 적 처치 시 불길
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

  // 장작(영웅): 화상 중 죽은 적 주변의 적에게 화상을 옮긴다
  spreadBurn(e) {
    const [ex, ey] = center(e);
    const F = Math.max(0, this.stage('fire')), b = e.status.burn;
    for (const o of this.enemies) {
      if (o === e || !o.alive || Math.hypot(center(o)[0] - ex, center(o)[1] - ey) > TAGS.fire.spreadRadius) continue;
      applyBurn(o, b.pct, TAGS.fire.maxStacks[F], Math.max(b.timer, TAGS.fire.duration));
    }
    this.effects.addImpact(ex, ey, TAGS.fire.spreadRadius, 3, 0.08, 0.2);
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
