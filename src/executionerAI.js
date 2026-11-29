// 엘리트 '쇠사슬 사형집행인' AI (맵·몬스터 설계안, STAGE1_HANDOFF). 글자 X, 사형 집행실의 엘리트.
//   순찰 → 플레이어가 같은 높이 aggroRange 안이면 바라보며 접근
//   → hookRange 안에서 재사용 대기(hookCooldownMin~Max 5~6초 무작위)가 끝나면 조준(aimTime 0.7초: 앞쪽에 빨간 사슬 선, 마지막 aimLockTime 은 진하게)
//   → 직선 갈고리 발사(hookSpeed): 날아가는 갈고리가 플레이어에 닿으면 걸려서 dragSpeed 로 끌려옴(대시 같은 무적·회피 중이면 그냥 지나감) → 곧바로 내려치기
//     내려치기: 전조 strikeWindup 0.5초 → 휘두름 → 후딜 strikeRecover(큼). 가까이서도 같은 내려치기를 한다
//   → 갈고리를 피하면(빗나가거나 벽에 막힘) 사슬을 회수하는 동안(retract) 무방비로 서 있다 = 반격 기회
// 조준·전조 중 맞아서 경직되거나 제어를 받으면 끊긴다. 엘리트라 CC 가 절반만 통한다(enemies.json 의 ccTimeMul·slowMul, status.js·enemy.js). 수치는 enemies.json 의 ai 항목.
import { overlaps } from './physics.js';

export class ExecutionerAI {
  constructor(cfg) {
    this.cfg = cfg;
    this.reset();
  }

  reset() {
    this.state = 'idle'; // idle | aim | hook | drag | windup | active | recover | retract
    this.timer = 0;
    this.hookCd = 0;
    this.head = null; // 갈고리 머리 { x, y, traveled }
  }

  get holdsFacing() { return this.state !== 'idle'; }
  get armored() { return false; }

  // 조준·전조·갈고리·끌어오기는 제어 효과로 끊김. 휘두름·후딜·회수 중에는 끊기지 않음(어차피 무방비)
  interrupt() {
    if (!['aim', 'hook', 'drag', 'windup'].includes(this.state)) return;
    this.state = 'idle';
    this.head = null;
    this.hookCd = this.nextCooldown();
  }

  nextCooldown() {
    const C = this.cfg;
    return C.hookCooldownMin + Math.random() * (C.hookCooldownMax - C.hookCooldownMin);
  }

  attackBox(e) {
    if (this.state !== 'active') return null;
    const R = this.cfg.strikeReach;
    return { x: e.dir > 0 ? e.x + e.w : e.x - R, y: e.y, w: R, h: e.h };
  }

  tick(e, dt) {
    if (this.hookCd > 0) this.hookCd -= dt; // 재사용 대기는 상태와 상관없이 흐름
  }

  update(e, dt, target, world) {
    const C = this.cfg;
    if (this.state === 'hook') return this.flyHook(e, dt, target, world);
    if (this.state === 'drag') return this.dragPlayer(e, dt, target);
    if (this.state !== 'idle') {
      this.timer -= dt;
      if (this.timer > 0) return 0;
      if (this.state === 'aim') this.fire(e);
      else if (this.state === 'windup') this.start('active', C.strikeActive);
      else if (this.state === 'active') this.start('recover', C.strikeRecover);
      else this.state = 'idle'; // recover | retract
      return 0;
    }
    if (!target) return e.dir * e.stats.moveSpeed;
    const dx = target.x + target.w / 2 - (e.x + e.w / 2);
    const dy = target.y + target.h / 2 - (e.y + e.h / 2);
    if (Math.abs(dx) > C.aggroRange || Math.abs(dy) > C.aggroDy) return e.dir * e.stats.moveSpeed; // 순찰
    e.dir = Math.sign(dx) || e.dir;
    if (Math.abs(dx) <= C.strikeRange) {
      this.start('windup', C.strikeWindup);
      return 0;
    }
    if (this.hookCd <= 0 && Math.abs(dx) <= C.hookRange) {
      this.start('aim', C.aimTime);
      return 0;
    }
    return e.groundAhead(world) ? e.dir * C.approachSpeed : 0;
  }

  fire(e) {
    this.state = 'hook';
    this.head = { x: e.x + e.w / 2, y: e.y + e.h / 2, traveled: 0 };
  }

  // 갈고리가 직선으로 날아감: 플레이어(무적·대시 회피가 아닐 때)에 닿으면 끌어오기, 벽·최대 사거리에서 빗나가면 회수
  flyHook(e, dt, target, world) {
    const C = this.cfg;
    const h = this.head;
    const step = C.hookSpeed * dt;
    h.x += e.dir * step;
    h.traveled += step;
    const T = world.tileSize ?? 32;
    const box = { x: h.x - C.hookSize / 2, y: h.y - C.hookSize / 2, w: C.hookSize, h: C.hookSize };
    if (target && overlaps(box, target) && !target.isInvincible) {
      this.state = 'drag';
      this.timer = C.dragMaxTime;
      return 0;
    }
    if (h.traveled >= C.hookRange || world.isSolid(Math.floor(h.x / T), Math.floor(h.y / T))) {
      h.total = h.traveled / C.retractSpeed;
      this.start('retract', h.total); // 사슬 회수 중 무방비
      this.hookCd = this.nextCooldown();
    }
    return 0;
  }

  // 끌려오는 동안 플레이어를 이쪽으로 당긴다. 가까워지면(dragStop) 바로 내려치기
  dragPlayer(e, dt, target) {
    const C = this.cfg;
    this.timer -= dt;
    const gap = target.x + target.w / 2 - (e.x + e.w / 2);
    if (this.timer <= 0 || Math.abs(gap) <= C.dragStop) {
      this.head = null;
      this.hookCd = this.nextCooldown();
      this.start('windup', C.strikeWindup);
      return 0;
    }
    this.head = { x: target.x + target.w / 2, y: e.y + e.h / 2, traveled: 0 };
    target.vx = -Math.sign(gap) * C.dragSpeed;
    target.stunTimer = Math.max(target.stunTimer, 0.08); // 끌려오는 동안은 조작 불가
    return 0;
  }

  start(state, time) {
    this.state = state;
    this.timer = time;
    if (state !== 'retract' && state !== 'hook') this.head = null;
  }

  draw(ctx, px, py, e) {
    const C = this.cfg;
    const cy = py + e.h / 2;
    const cx0 = px + e.w / 2;
    if (this.state === 'aim') {
      const locked = this.timer <= C.aimLockTime;
      ctx.strokeStyle = locked ? 'rgba(255,60,60,0.9)' : 'rgba(255,120,120,0.35)';
      ctx.lineWidth = locked ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(cx0, cy);
      ctx.lineTo(cx0 + e.dir * C.hookRange, cy);
      ctx.stroke();
    } else if (this.head && ['hook', 'drag', 'retract'].includes(this.state)) {
      const hx = this.state === 'retract' ? cx0 + e.dir * this.head.traveled * Math.max(0, this.timer / this.head.total) : this.head.x - (e.x - px); // 회수 중에는 머리가 돌아옴
      ctx.strokeStyle = '#c9ced6';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(cx0, cy);
      ctx.lineTo(hx, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e8edf5';
      ctx.fillRect(hx - C.hookSize / 2, cy - C.hookSize / 2, C.hookSize, C.hookSize);
    } else if (this.state === 'windup') {
      ctx.fillStyle = Math.floor(this.timer * 40) % 2 ? '#ffffff' : '#ffcc4d';
      ctx.fillRect(cx0 - 4, py - 16, 8, 8);
    } else if (this.state === 'active') {
      const R = C.strikeReach;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(e.dir > 0 ? px + e.w : px - R, py + 4, R, e.h - 8);
    }
  }
}
