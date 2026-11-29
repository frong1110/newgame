// 엘리트 '쇠사슬 사형집행인' AI (맵·몬스터 설계안: 사슬로 플레이어를 끌어당김). 글자 X, 사형 집행실의 엘리트.
//   순찰 → 플레이어가 같은 높이 aggroRange 안이면 바라보며 접근
//   → hookRange 안에서 hookCooldown 이 끝나면 조준(aimTime 0.8초: 앞쪽에 빨간 사슬 선, 마지막 aimLockTime 은 진하게 고정 = 피할 틈)
//   → 사슬을 쏜다: 선 위에 플레이어가 있고(같은 높이, 벽에 안 막힘) 무적·대시 회피 중이 아니면 걸려서 dragSpeed 로 끌려옴(dragStop 거리까지)
//   → 곧바로 내려치기(strikeWindup 전조 → strikeActive 휘두름 → strikeRecover 후딜). 가까이서도 같은 내려치기를 한다
// 전조·조준 중 맞아서 경직되거나 제어를 받으면 끊긴다. 끌려오는 동안 이쪽이 제어를 받아도 사슬이 풀린다. 수치는 enemies.json 의 ai 항목.
export class ExecutionerAI {
  constructor(cfg) {
    this.cfg = cfg;
    this.reset();
  }

  reset() {
    this.state = 'idle'; // idle | aim | drag | windup | active | recover
    this.timer = 0;
    this.hookCd = 0;
    this.dragLeft = 0;
  }

  get holdsFacing() { return this.state !== 'idle'; }
  get armored() { return false; }

  interrupt() {
    if (this.state === 'idle' || this.state === 'recover') return;
    this.state = 'idle';
    this.hookCd = this.cfg.hookCooldown;
  }

  attackBox(e) {
    if (this.state !== 'active') return null;
    const R = this.cfg.strikeReach;
    return { x: e.dir > 0 ? e.x + e.w : e.x - R, y: e.y, w: R, h: e.h };
  }

  // 앞쪽 사슬 선 위에 플레이어가 있는가 (같은 높이, 사거리 안, 벽에 안 막힘)
  hits(e, p, world) {
    const C = this.cfg;
    const ex = e.x + e.w / 2, dx = p.x + p.w / 2 - ex;
    if (Math.sign(dx) !== e.dir || Math.abs(dx) > C.hookRange || Math.abs(p.y + p.h / 2 - (e.y + e.h / 2)) > C.hookDy) return false;
    const T = world.tileSize ?? 32;
    for (let x = ex; Math.abs(x - ex) < Math.abs(dx); x += e.dir * 16) if (world.isSolid(Math.floor(x / T), Math.floor((e.y + e.h / 2) / T))) return false;
    return true;
  }

  update(e, dt, target, world) {
    const C = this.cfg;
    if (this.state === 'idle') this.hookCd -= dt;
    if (this.state !== 'idle') {
      this.timer -= dt;
      if (this.state === 'drag') return this.dragPlayer(e, dt, target);
      if (this.state === 'aim' && this.timer <= 0) this.fire(e, target, world);
      else if (this.timer <= 0) {
        if (this.state === 'windup') this.start('active', C.strikeActive);
        else if (this.state === 'active') this.start('recover', C.strikeRecover);
        else this.state = 'idle';
      }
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

  fire(e, target, world) {
    const C = this.cfg;
    this.hookCd = C.hookCooldown;
    if (target && this.hits(e, target, world) && !target.isInvincible) {
      this.state = 'drag';
      this.timer = C.dragMaxTime;
      return;
    }
    this.start('recover', C.missRecover); // 빗나감: 짧은 틈
  }

  // 끌려오는 동안 플레이어를 이쪽으로 당긴다. 가까워지면(dragStop) 바로 내려치기
  dragPlayer(e, dt, target) {
    const C = this.cfg;
    const gap = target.x + target.w / 2 - (e.x + e.w / 2);
    if (this.timer <= 0 || Math.abs(gap) <= C.dragStop || !target) {
      this.start('windup', C.strikeWindup);
      return 0;
    }
    e.dragTarget = target; // 사슬 그리기용
    target.vx = -Math.sign(gap) * C.dragSpeed;
    target.stunTimer = Math.max(target.stunTimer, 0.08); // 끌려오는 동안은 조작 불가
    return 0;
  }

  start(state, time) {
    this.state = state;
    this.timer = time;
  }

  draw(ctx, px, py, e) {
    const C = this.cfg;
    const cy = py + e.h / 2;
    if (this.state === 'aim') {
      const locked = this.timer <= C.aimLockTime;
      ctx.strokeStyle = locked ? 'rgba(255,60,60,0.9)' : 'rgba(255,120,120,0.35)';
      ctx.lineWidth = locked ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(px + e.w / 2, cy);
      ctx.lineTo(px + e.w / 2 + e.dir * C.hookRange, cy);
      ctx.stroke();
    } else if (this.state === 'drag' && e.dragTarget) {
      ctx.strokeStyle = '#c9ced6';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(px + e.w / 2, cy);
      ctx.lineTo(e.dragTarget.x + e.dragTarget.w / 2 - (e.x - px), cy);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (this.state === 'windup') {
      ctx.fillStyle = Math.floor(this.timer * 40) % 2 ? '#ffffff' : '#ffcc4d';
      ctx.fillRect(px + e.w / 2 - 4, py - 16, 8, 8);
    } else if (this.state === 'active') {
      const R = C.strikeReach;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(e.dir > 0 ? px + e.w : px - R, py + 4, R, e.h - 8);
    }
  }
}
