// 스킬 트리. 스킬은 src/data/skills.json 에 데이터로 정의하고,
// 각 스킬의 effects 가 플레이어 기본 수치(player.json)를 바꾼다.
//   effect: { stat: "dash.speed", op: "mul" | "add" | "set", value }
// 한 판(run) 동안 쌓이고, 죽으면(reset) 초기화된다.
import { SKILLS, AUGMENTS } from './data/index.js';

export class SkillTree {
  constructor(baseStats) {
    this.baseStats = baseStats;
    this.weapon = baseStats.weapon; // 주 무기 (판 시작 때 정함. 테스트용으로 트리 화면에서 바꿀 수 있음)
    this.trees = SKILLS.trees;
    this.byId = {};
    for (const [treeId, tree] of Object.entries(this.trees)) {
      for (const skill of tree.skills) this.byId[skill.id] = { ...skill, tree: treeId };
    }
    this.reset();
  }

  reset() {
    this.owned = new Set();
    this.augments = []; // 상자에서 얻은 증강 [{ id, rarity(0 일반·1 희귀·2 영웅) }]
    this.stats = this.computeStats();
  }

  has(id) {
    return this.owned.has(id);
  }

  // 설계만 있고 아직 동작이 없는 스킬 (트리에 '준비 중'으로 보임)
  isImplemented(id) {
    return this.byId[id].implemented !== false;
  }

  // 선행 스킬을 모두 가졌고 아직 안 배운, 구현된 스킬
  isLearnable(id) {
    const s = this.byId[id];
    return this.isImplemented(id) && !this.owned.has(id) && s.requires.every((r) => this.owned.has(r));
  }

  setWeapon(weapon) {
    this.weapon = weapon;
    this.stats = this.computeStats();
  }

  learnable() {
    return Object.keys(this.byId).filter((id) => this.isLearnable(id));
  }

  learn(id) {
    if (!this.isLearnable(id)) return false;
    this.owned.add(id);
    this.stats = this.computeStats();
    return true;
  }

  // 테스트용: 선행 스킬까지 한 번에 배우기
  learnWithRequirements(id) {
    if (!this.isImplemented(id)) return false;
    for (const r of this.byId[id].requires) if (!this.owned.has(r)) this.learnWithRequirements(r);
    return this.learn(id);
  }

  // 테스트용: 스킬과, 그 스킬이 있어야 하는 스킬들까지 해제
  unlearn(id) {
    if (!this.owned.has(id)) return false;
    this.owned.delete(id);
    for (const other of [...this.owned]) {
      if (this.byId[other].requires.includes(id)) this.unlearn(other);
    }
    this.stats = this.computeStats();
    return true;
  }

  // 스킬 트리 화면에서 누를 때: 있으면 해제, 없으면 (선행 스킬 포함) 배우기
  toggle(id) {
    return this.owned.has(id) ? this.unlearn(id) : this.learnWithRequirements(id);
  }

  // 트리 화면에 그리는 순서대로 나열한 스킬 id (page: 0 무기·이동 트리, 1 공용 증강 태그)
  orderedIds(page = 0) {
    return Object.values(this.trees).filter((t) => (t.page ?? 0) === page).flatMap((t) => t.skills.map((s) => s.id));
  }

  // 배울 수 있는 스킬 중 무작위 후보 (최대 choiceCount 개)
  randomChoices(rng = Math.random) {
    const pool = this.learnable();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, SKILLS.choiceCount).map((id) => this.byId[id]);
  }

  // ---- 갈래 선택 (설계안 '갈래를 얻는 법') ----
  // 갈래: 사슬 트리의 열(결박·투척·분동)과 대시 트리(이동). 한 번 고르면 그 갈래의 다음 단계를 받는다.
  branchList() {
    const out = [];
    const chain = this.trees.chainWeapon;
    chain.branches.forEach((label, col) => {
      out.push({ key: `chain${col}`, label, skills: chain.skills.filter((s) => s.pos[0] === col).sort((a, b) => a.pos[1] - b.pos[1]), move: false });
    });
    out.push({ key: 'move', label: '이동', skills: [...this.trees.dash.skills].sort((a, b) => a.pos[1] - b.pos[1]), move: true });
    return out.map((b) => {
      const tier = b.skills.filter((s) => this.owned.has(s.id)).length;
      const next = b.skills.find((s) => this.isLearnable(s.id));
      return { ...b, tier, next };
    });
  }

  // 갈래 선택 후보 (설계안 '런 진행·갈래 선택 규칙'). 이동 갈래는 별도 트랙이라 후보에 나오지 않는다.
  //   첫 선택(키우는 갈래가 없을 때): 이동을 뺀 모든 갈래의 1단계를 보여 주고 직접 고른다.
  //   그 뒤: 후보는 항상 2개. 한 칸은 가장 높은 단계까지 키운 갈래의 다음 단계(확정, 같은 단계가 여럿이면 그중 무작위),
  //   나머지 한 칸은 키우지 않는 갈래에서 무작위(없으면 키우는 다른 갈래 중 무작위). 3단계를 완성한 갈래는 빠지고,
  //   키우는 갈래가 전부 완성됐으면 두 칸 모두 무작위. 3단계 완성은 무기(사슬) 갈래 중 하나뿐.
  branchChoices(rng = Math.random) {
    const chain = this.branchList().filter((b) => !b.move);
    const chainDone = chain.some((b) => b.tier >= 3);
    const eligible = chain.filter((b) => b.next && !(chainDone && b.skills.indexOf(b.next) === 2));
    const pick = (list) => list[Math.floor(rng() * list.length)];
    const out = (list) => list.map((br) => ({ ...this.byId[br.next.id], branchLabel: br.label, tierLabel: br.tier + 1 }));
    if (!chain.some((b) => b.tier >= 1)) return out(eligible); // 첫 선택: 직접 고름
    const raised = eligible.filter((b) => b.tier >= 1);
    const fresh = eligible.filter((b) => b.tier === 0);
    const picks = [];
    if (raised.length) {
      const top = Math.max(...raised.map((b) => b.tier));
      const a = pick(raised.filter((b) => b.tier === top));
      picks.push(a);
      const rest = fresh.length ? fresh : raised.filter((b) => b !== a);
      if (rest.length) picks.push(pick(rest));
    } else {
      // 키우는 갈래가 전부 완성(또는 다음 단계 없음): 두 칸 모두 무작위
      const pool = [...fresh];
      while (picks.length < 2 && pool.length) picks.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    }
    return out(picks);
  }

  // 증강 3택1 후보 (상자): 증강 5종 중 서로 다른 choiceCount 개를 무작위로 뽑고, 각각 등급(일반/희귀/영웅)을 확률대로 굴린다.
  // 카드에 보일 이름·설명·태그/등급 표시를 함께 만든다. 고르면 addAugment
  augmentChoices(rng = Math.random) {
    const pool = [...AUGMENTS.list];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const total = AUGMENTS.rarities.reduce((s, r) => s + r.weight, 0);
    const rollRarity = () => {
      let x = rng() * total;
      for (let r = 0; r < AUGMENTS.rarities.length; r++) { x -= AUGMENTS.rarities[r].weight; if (x < 0) return r; }
      return AUGMENTS.rarities.length - 1;
    };
    return pool.slice(0, SKILLS.choiceCount).map((a) => {
      const rarity = rollRarity();
      const R = AUGMENTS.rarities[rarity];
      return { id: `aug:${a.id}`, augment: true, augmentId: a.id, rarity, name: a.name, description: a.text[rarity], cornerLabel: `${a.tag} · ${R.name}`, cornerColor: R.color, requires: [] };
    });
  }

  addAugment(id, rarity) {
    this.augments.push({ id, rarity });
    this.stats = this.computeStats();
  }

  // 화면에 나열할 보유 증강 이름 ("근력 단련 (희귀)")
  augmentNames() {
    return this.augments.map((a) => `${AUGMENTS.list.find((x) => x.id === a.id).name} (${AUGMENTS.rarities[a.rarity].name})`);
  }

  // 기본 수치에 보유 스킬 효과를 순서대로 적용한 새 수치 객체
  computeStats() {
    const stats = structuredClone(this.baseStats);
    stats.weapon = this.weapon;
    for (const id of this.owned) {
      for (const e of this.byId[id].effects) applyEffect(stats, e);
    }
    for (const a of this.augments) {
      for (const e of AUGMENTS.list.find((x) => x.id === a.id).effects[a.rarity]) applyEffect(stats, e);
    }
    return stats;
  }
}

function applyEffect(stats, { stat, op, value }) {
  const keys = stat.split('.');
  const last = keys.pop();
  const target = keys.reduce((obj, k) => obj[k], stats);
  if (!(last in target)) throw new Error(`skills.json: 알 수 없는 수치 "${stat}"`);
  if (op === 'add') target[last] += value;
  else if (op === 'mul') target[last] *= value;
  else if (op === 'set') target[last] = value;
  else throw new Error(`skills.json: 알 수 없는 op "${op}"`);
}
