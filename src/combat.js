// 한 프레임의 타격 판정을 모아서 처리한다. hitstop 은 { t } 객체로 받아 화면 멈춤 시간을 갱신한다
//   - 내리꽂기(대시 트리) 충격, 내리찍기(사슬 무기) 충격 이펙트
//   - 플레이어 공격(휘두르기·검) → 적, 끝부분 적중 효과(불꽃·번쩍임·효과음·감기, 최대 스택 방출 태그)
//   - 던져져 날아가는 적 → 다른 적 (회전 투척)
//   - 적 몸통·근접 공격(돌격형) → 플레이어
import { overlaps } from './physics.js';
import { playSfx } from './audio.js';
import { bindWithCap } from './bindChains.js';
import { emitTag, tagStage } from './tags.js';
import { TAGS } from './data/index.js';
import { shieldCfg, breakShield } from './shield.js';

// 내리꽂기: 몸쪽 ~ 분동이 떨어진 지점(left~right), 위로 height 안의 적에게 큰 피해
function resolveSlam(player, enemies, effects, hitstop) {
  // 사슬 무기 내리찍기 충격 (피해는 chain.js 에서 이미 처리)
  const ci = player.pullChain.takeImpact();
  if (ci) effects.addImpact(ci.x, ci.y, ci.r, ci.shake, ci.shakeTime, ci.waveTime);

  const s = player.takeSlamImpact();
  if (!s) return;
  const area = { x: s.left, y: s.y - s.height, w: s.right - s.left, h: s.height + 8 };
  for (const e of enemies) {
    if (!e.alive || !overlaps(area, e)) continue;
    // 밀어내는 방향은 플레이어 기준 (분동이 떨어진 곳 기준이면 플레이어 쪽으로 밀릴 수 있음)
    const dir = Math.sign(e.x + e.w / 2 - (player.x + player.w / 2)) || player.facing;
    if (!e.takeHit(s.damage, dir, s.knockbackX, s.knockbackY, s.hitId)) continue;
    // 사슬 무기면 휘두르기 끝부분 거리로 밀어낸다 (바로 X 로 끝부분 적중을 노릴 수 있게)
    if (s.pushToTip && player.usesChainWeapon) {
      const tx = player.tipRangeX(dir, e.w);
      if (dir > 0 ? tx > e.x : tx < e.x) e.pushTo(tx, s.pushTime, s.pushStun); // 바깥쪽으로만 민다
    }
  }
  hitstop.t = Math.max(hitstop.t, s.hitstop);
  // 충격파는 맞는 범위 전체에 퍼지게 (몸쪽 ~ 분동)
  effects.addImpact((s.left + s.right) / 2, s.y, (s.right - s.left) / 2, s.shake, s.shakeTime, s.waveTime);
}

// 철퇴 폭풍으로 날려진 적이 벽·바닥에 닿아 터짐: 그 적이 피해·기절, 반경 안 다른 적은 피해
let blastSeq = 0;
// 요요 투척 적중 임팩트: 번쩍임 + 충격파 + 화면 흔들림 + 효과음 (mul 배로 키움). 수치는 player.json pullChain.yoyoImpact*
function yoyoImpact(effects, C, x, y, mul) {
  effects.addTipHit(x, y);
  effects.addImpact(x, y, C.yoyoImpactRadius * mul, C.yoyoImpactShake * mul, C.yoyoImpactShakeTime, C.yoyoImpactWaveTime);
  playSfx('tipHit');
}

function resolveBlasts(enemies, effects, hitstop) {
  for (const e of enemies) {
    const b = e.blast;
    if (!b) continue;
    e.blast = null;
    if (e.alive) e.takeShare(b.selfDamage);
    const id = `blast${++blastSeq}`;
    for (const o of enemies) {
      if (o === e || !o.alive) continue;
      if (b.group != null && o.flight?.group === b.group) continue; // 같이 날아가는 중인 적은 폭발에 밀리지 않고 각자 터진다
      const dx = Math.max(o.x - b.x, 0, b.x - (o.x + o.w)), dy = Math.max(o.y - b.y, 0, b.y - (o.y + o.h));
      if (Math.hypot(dx, dy) > b.radius) continue;
      o.takeHit(b.damage, Math.sign(o.x + o.w / 2 - b.x) || 1, b.knockX, b.knockY, id);
    }
    effects.addImpact(b.x, b.y, b.radius, b.shake, b.shakeTime, b.waveTime);
    hitstop.t = Math.max(hitstop.t, b.hitstop);
  }
}

// 돌격형 별의 힘 변이: 돌진이 끝나며 결정 파편이 터져 반경 안 플레이어에게 피해
function resolveShardBursts(player, enemies, effects) {
  for (const e of enemies) {
    const b = e.shardBurst;
    if (!b) continue;
    e.shardBurst = null;
    const dx = Math.max(player.x - b.x, 0, b.x - (player.x + player.w)), dy = Math.max(player.y - b.y, 0, b.y - (player.y + player.h));
    if (Math.hypot(dx, dy) <= b.r) player.hurt(Math.sign(player.x + player.w / 2 - b.x) || 1);
    effects.addImpact(b.x, b.y, b.r, 3, 0.1, 0.25);
  }
}

// 자폭형이 터짐: 반경 안의 플레이어(playerDamage)와 다른 몬스터(enemyDamage, 아군 포함)에게 피해
function resolveExplosions(player, enemies, effects, hitstop) {
  for (const e of enemies) {
    const b = e.explosion;
    if (!b) continue;
    e.explosion = null;
    const dx = Math.max(player.x - b.x, 0, b.x - (player.x + player.w)), dy = Math.max(player.y - b.y, 0, b.y - (player.y + player.h));
    if (Math.hypot(dx, dy) <= b.r) player.hurt(Math.sign(player.x + player.w / 2 - b.x) || 1, b.playerDamage);
    for (const o of enemies) {
      if (o !== e && o.alive && Math.hypot(Math.max(o.x - b.x, 0, b.x - (o.x + o.w)), Math.max(o.y - b.y, 0, b.y - (o.y + o.h))) <= b.r) o.takeShare(b.enemyDamage);
    }
    effects.addImpact(b.x, b.y, b.r, 6, 0.15, 0.35);
    playSfx('tipHit');
    hitstop.t = Math.max(hitstop.t, 0.06);
  }
}

export function resolveCombat(player, enemies, effects, hitstop) {
  resolveSlam(player, enemies, effects, hitstop);
  player.resolveBurstShock(enemies, effects);
  player.resolveAirLanding(enemies, effects); // 공중 3타 착지 충격파 (airMoves.js)
  resolveShardBursts(player, enemies, effects);
  resolveExplosions(player, enemies, effects, hitstop);
  resolveBlasts(enemies, effects, hitstop);
  hitstop.t = Math.max(hitstop.t, player.flail.takeHitstop());
  // 사슬(대시·당기기)로 적을 맞힌 경우
  for (const c of [player.chain, player.pullChain]) {
    const h = c.takeHitstop();
    if (h > 0) hitstop.t = Math.max(hitstop.t, h);
  }
  for (const e of enemies) {
    if (!e.alive) continue;
    // 플레이어 공격 → 적
    const hit = player.attackHitTest(e);
    if (hit && e.takeHit(hit.damage, hit.dir ?? player.facing, hit.knockbackX, hit.knockbackY, player.attackId)) {
      hitstop.t = hit.hitstop;
      player.gainInertia(hit.tip, e); // 분동 갈래: 직접 적중으로 관성 축적 (막힌 타격·강화 공격은 안 쌓임)
      if (hit.stun > 0 && !e.blocked && !e.ai?.armored) e.stunTimer = Math.max(e.stunTimer, hit.stun); // 초과 소환 1타: 강한 경직
      if (hit.breakShield && shieldCfg(e)) breakShield(e); // 초과 소환 3타: 방패 벗기기 (끌어오지는 않음)
      if (player.execBuffTimer > 0) {
        player.execBuffSwing = player.attackId; // 처형 3단계: 이번 휘두르기 전체가 강화, 다음 휘두르기부터는 소모됨
        player.execBuffTimer = 0;
      }
      if (e.blocked) { // 방패에 막힘: 불꽃만, 결박·태그 효과 없음
        const bp = hit.point ?? [e.x + (e.dir > 0 ? e.w : 0), e.y + e.h / 2];
        effects.addTipHit(bp[0], bp[1]);
        playSfx('tipHit');
      } else if (hit.tip) {
        effects.addTipHit(hit.point[0], hit.point[1]);
        playSfx('tipHit');
        if (hit.bind > 0) bindWithCap(player, enemies, e, hit.bind, hit.chain); // 감기: 캐릭터와 사슬로 이어 묶음 (동시에 bindMaxTargets 명까지)
        else if (player.usesChainWeapon && tagStage(player, 'bind') >= 0) bindWithCap(player, enemies, e, TAGS.bind.tagBindTime, TAGS.bind.tagChainTime, false, { capBase: 0 }); // 구속 태그: 결박 갈래가 없어도 끝부분 적중 시 상한(태그 보너스)만큼 묶임
        // 태그 효과 연결 지점: 휘두르기 끝부분 적중(관성 강화 공격은 releaseHit)
        if (player.usesChainWeapon) emitTag(hit.max ? 'releaseHit' : 'tipHit', { enemy: e, damage: hit.damage, point: hit.point });
      } else if (!player.usesChainWeapon && !e.blocked && tagStage(player, 'bind') >= 0 && Math.random() < TAGS.bind.swordChance) {
        // 구속 태그, 사슬이 아닌 무기: 적중 시 20% 로 0.5초 속박 (기본 상한 2명, 사슬 없이 제자리에 묶임)
        bindWithCap(player, enemies, e, TAGS.bind.swordBindTime, TAGS.bind.swordBindTime, false, { capBase: TAGS.bind.swordBaseCap, anchor: null });
      } else if (player.usesChainWeapon && !e.blocked) emitTag('bodyHit', { enemy: e, damage: hit.damage, point: hit.point }); // 몸통 적중도 부가 연결 지점(확률 절반)
    }
    // 요요 투척: 벽에 부딪힘(더 큰 충격)·도착 마무리 타격 이펙트
    if (e.yoyoFx) {
      yoyoImpact(effects, e.yoyoFx.C, e.yoyoFx.x, e.yoyoFx.y, e.yoyoFx.mul);
      e.yoyoFx = null;
    }
    // 던져져 날아가는 적(공중 상태) → 다른 적 (회전 투척). 띄워진 적은 피해 없음
    if (e.flight && e.flight.damage > 0) {
      for (const other of enemies) {
        if (other === e || !other.alive || !overlaps(e, other)) continue;
        const T = e.flight;
        if (T.group != null && other.flight?.group === T.group) continue; // 같이 날린 적끼리는 서로 피해 없음
        if (other.takeHit(T.damage, Math.sign(e.vx) || 1, T.knockbackX, T.knockbackY, T.hitId)) {
          hitstop.t = T.hitstop;
          if (T.kind === 'yoyo') yoyoImpact(effects, T.C, (e.x + e.w / 2 + other.x + other.w / 2) / 2, (e.y + e.h / 2 + other.y + other.h / 2) / 2, 1); // 요요 투척 적중 임팩트
          // 요요 투척: 던진 적도 다른 적에 부딪히면 추가 피해 (구간당 상대마다 1회)
          // 돌아오는 길에 부딪힌 적은 휘감겨 함께 끌려옴 (일반 적 yoyoDragMax(1)마리. 보스 본체·붙잡을 수 없는 적·`yoyoDraggable: false` 인 적(엘리트·방패형) 제외)
          if (T.kind === 'yoyo' && T.leg === 'back' && T.dragged.length < T.C.yoyoDragMax && !other.boss && other.stats.yoyoDraggable !== false && other.grabbable !== false && !T.dragged.includes(other)) T.dragged.push(other);
          if (T.bumpDamage && !T.bumped.has(other)) {
            T.bumped.add(other);
            e.takeHit(T.bumpDamage, -(Math.sign(e.vx) || 1), 0, 0, `${T.hitId}-bump-${T.bumped.size}`);
          }
        }
      }
    }
    // 적 몸통 → 플레이어 (경직 중인 적은 공격 판정 없음). 돌격형이 근접으로 휘두르는 영역도 같음
    const swing = e.ai?.attackBox(e);
    if (e.stunTimer <= 0 && (overlaps(player, e) || (swing && overlaps(player, swing)))) {
      const fromDir = player.x + player.w / 2 < e.x + e.w / 2 ? -1 : 1;
      // 돌격형의 돌진이 플레이어를 맞히면(무적·대시 회피로 피한 경우는 제외) 돌진이 끝나고 지침으로 넘어간다
      if (player.hurt(fromDir) && e.ai?.state === 'charge') e.ai.endCharge(e);
    }
  }
}
