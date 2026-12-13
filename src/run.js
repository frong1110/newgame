// 런 진행: 스테이지 시작·처음부터·방 전환·이름 배너, 스테이지 시작 갈래 선택, 선택 창, 상자, 문.
// 공유 상태는 gameState.js 의 S. main.js 가 매 프레임 필요한 함수를 부른다.
import { GAME, LEVELS, SKILLS } from './data/index.js';
import { S, applySkills } from './gameState.js';
import { Input } from './input.js';
import { Enemy } from './enemy.js';
import { overlaps } from './physics.js';
import { playSfx } from './audio.js';
import { hitTestChoice } from './skillUI.js';
import { chestInReach, chestChoices } from './chest.js';
import { stageRoomOrder, stageRoomPlan } from './random.js';

// ---- 적·문 상태 ----

export function enemiesCleared() { return S.enemies.every((e) => !e.alive); }
// 문은 적을 모두 처치하고, 방에 상자가 있으면 그 상자도 열어야 열린다
export function doorsOpen() { return enemiesCleared() && S.world.chests.every((c) => c.opened); }

// ---- 방 불러오기 ----

// 스테이지의 방 목록: stageLayout 이 있으면 난이도 곡선에 맞춰 뽑고(마지막은 엘리트), 없으면 첫 방만 고정하고 섞음. 방 조각 스테이지가 아니면 null
function newRoomList(id) {
  if (!GAME.stages[id]) return null;
  return GAME.stageLayout?.[id] ? stageRoomPlan(GAME.stageLayout[id]) : stageRoomOrder(GAME.stages[id], GAME.stageFirstRoom[id]);
}

// 맵·적을 제자리에서 바꾼다 (다른 모듈이 enemies 배열을 들고 있어서 새로 만들지 않음)
export function loadMap(rows) {
  S.player.roomHeals = 0; // 방마다 흡혈 횟수 새로
  S.tagEffects?.reset(); // 잿더미 장판·낙뢰 간격 초기화
  S.world.load(rows);
  S.enemies.length = 0;
  S.enemies.push(...S.world.enemySpawns.map((pos) => new Enemy(pos.type, pos)));
}

function loadRoom(i) {
  S.roomIndex = i;
  loadMap(LEVELS[S.roomList[i]]);
}

// 스테이지 이름(큰 제목) + 맵 이름(작은 소제목) 배너. 배너 동안 적·플레이어는 멈춘다 (갑작스러운 공격 방지)
// 스테이지를 시작할 때와 다음 방으로 넘어갈 때마다 띄운다. 방 조각 목록이면 소제목은 그 방의 이름(game.json roomNames)
function showIntro() {
  if (!S.introEnabled) { S.mode = 'play'; return; }
  const sub = S.roomList ? GAME.roomNames[S.roomList[S.roomIndex]] : S.stageEntry.sub;
  S.intro = { name: S.stageEntry.name, sub, t: GAME.stageIntroTime, total: GAME.stageIntroTime };
  S.mode = 'intro';
}

// 배너 시간을 흘려 보낸다. 끝나면 플레이로 (스테이지 시작 갈래 선택이 남았으면 선택 창)
export function updateIntro(dt) {
  S.intro.t -= dt;
  if (S.intro.t <= 0) {
    S.mode = 'play';
    if (S.stagePicks > 0) openStagePick(); // 배너가 끝나면 스테이지 시작 갈래 선택
  }
}

// ---- 스테이지·판 시작 ----

// 고른 스테이지로 새 판을 시작하고, 배너를 띄운다
export function startStage(i) {
  const s = GAME.stageMenu[i];
  S.stageEntry = s;
  S.introEnabled = true;
  S.roomList = newRoomList(s.id); // 첫 방은 고정, 나머지 방과 순서는 판마다 무작위 (stageLayout 이 있으면 난이도 곡선에 맞춰 뽑고 마지막은 엘리트)
  S.roomIndex = 0;
  S.skillTree.reset();
  applySkills();
  S.player.hp = S.player.stats.maxHp;
  loadMap(S.roomList ? LEVELS[S.roomList[0]] : LEVELS[s.id]);
  S.player.respawn(S.world.spawn.x, S.world.spawn.y);
  S.projectiles.list = [];
  S.bindPull.state = null;
  S.room = 1;
  S.clearTimer = -1;
  S.snapCamera();
  S.stagePicks = S.roomList ? GAME.stageStartPicks : 0; // 방 조각으로 이어지는 실제 스테이지만 (테스트 맵 제외)
  showIntro();
}

// 한 판 초기화 (죽음 대신 R). 스킬도 모두 사라진다
export function resetRun() {
  S.skillTree.reset();
  applySkills();
  S.player.hp = S.player.stats.maxHp;
  S.room = 1;
  if (S.roomList && S.introEnabled) S.roomList = newRoomList(S.stageEntry.id); // 처음부터 다시: 방을 새로 뽑음
  S.world.chests.forEach((c) => { c.opened = false; });
  S.player.roomHeals = 0;
  S.player.resetInertia();
  S.tagEffects?.reset();
  if (S.roomList) loadRoom(0);
  S.player.respawn(S.world.spawn.x, S.world.spawn.y);
  S.enemies.forEach((e) => e.reset());
  S.projectiles.list = [];
  S.bindPull.state = null;
  S.room = 1;
  S.clearTimer = -1;
  S.mode = 'play';
  if (S.introEnabled && S.roomList) {
    S.stagePicks = GAME.stageStartPicks; // 처음부터 다시 하면 스테이지 시작 갈래 선택도 다시
    openStagePick();
  }
}

function nextRoom() {
  S.room++;
  S.player.resetInertia(); // 관성은 방을 옮기면 0
  // 방 조각 목록이면 다음 조각을 불러옴 (끝나면 처음으로. 스테이지 종료 연출은 아직 없음)
  if (S.roomList) loadRoom((S.roomIndex + 1) % S.roomList.length);
  else {
    S.enemies.forEach((e) => e.reset());
    S.world.chests.forEach((c) => { c.opened = false; });
    S.player.roomHeals = 0;
  }
  showIntro();
}

// ---- 선택 창 ----

// 선택 창을 연다. heading 이 있으면 상자·스테이지 시작 선택(고른 뒤 플레이로 돌아감), 없으면 방 클리어 선택(고른 뒤 다음 방)
function openChoice(choices, heading) {
  S.choices = choices;
  S.choiceHeading = heading ?? null;
  S.selected = 0;
  S.lastTapped = -1;
  S.hoverIdx = -1;
  S.chestChoice = !!heading;
  S.mode = 'choice';
}

// 스테이지 시작 갈래 선택 (설계안 '런 진행·갈래 선택 규칙'): 스테이지가 시작될 때마다 무기 갈래를 하나 골라 그 갈래의 다음 단계를 받는다
function openStagePick() {
  const c = S.skillTree.branchChoices();
  if (!c.length) { S.stagePicks = 0; S.mode = 'play'; return; }
  openChoice(c, { title: '갈래 선택', sub: '무기 갈래를 하나 고르세요 (그 갈래의 다음 단계를 받아요)' });
}

function pickSkill(i) {
  const s = S.choices[i];
  if (!s) return;
  if (s.augment) S.skillTree.addAugment(s.augmentId, s.rarity);
  else S.skillTree.learn(s.id);
  applySkills();
  if (S.stagePicks > 0 && --S.stagePicks > 0) return openStagePick(); // 이번 스테이지 시작에 고를 갈래가 더 남음
  if (S.chestChoice) {
    S.chestChoice = false;
    S.mode = 'play';
  } else nextRoom();
}

export function updateChoice() {
  const n0 = S.choices.length;
  // 마우스를 올린 카드는 선택 표시를 가져가고 커진다 (올린 카드가 바뀔 때만 — 그 뒤에는 키보드로도 고를 수 있음)
  const m = S.getMouse();
  const h = m ? hitTestChoice(n0, m.x, m.y) : -1;
  if (h !== S.hoverIdx) {
    S.hoverIdx = h;
    if (h >= 0) S.selected = h;
  }
  if (S.pendingClick) {
    const click = S.pendingClick;
    const i = hitTestChoice(n0, click.x, click.y);
    S.pendingClick = null;
    if (i >= 0) {
      if (!click.touch) return pickSkill(i); // 마우스: 한 번 클릭으로 확정
      // 터치: 카드를 탭하면 선택 표시, 같은 카드를 한 번 더 탭하면 확정 (실수로 누르는 것을 막음)
      if (i === S.selected && S.lastTapped === i) return pickSkill(i);
      S.selected = i;
      S.lastTapped = i;
    }
  }
  const n = S.choices.length;
  for (let i = 0; i < n; i++) if (Input.wasPressed(`Digit${i + 1}`)) return pickSkill(i);
  if (Input.wasPressed('ArrowLeft')) S.selected = (S.selected + n - 1) % n;
  if (Input.wasPressed('ArrowRight')) S.selected = (S.selected + 1) % n;
  if (['Enter', 'Space', 'KeyX'].some((k) => Input.wasPressed(k))) pickSkill(S.selected);
}

// ---- 게임 오버 ----

// 체력이 0 이 되면 게임 오버: 게임이 멈추고 화면이 어두워진다
export function enterGameOver() {
  S.mode = 'gameover';
  S.gameOver = { t: 0, room: S.room };
  S.pendingClick = null;
}

// 게임 오버 화면 입력: 잠깐(gameOverDelay) 뒤 Enter/Space/X/클릭 = 새로 시작, Esc = 스테이지 선택(메뉴로 시작한 판만)
export function updateGameOver(dt) {
  const go = S.gameOver;
  go.t += dt;
  const click = S.pendingClick;
  S.pendingClick = null;
  if (go.t < GAME.gameOverDelay) return;
  const fromMenu = S.introEnabled && S.stageEntry;
  if (fromMenu && Input.wasPressed('Escape')) {
    S.mode = 'menu';
    S.menuPage = 'select';
    return;
  }
  if (!(click || ['Enter', 'Space', 'KeyX'].some((k) => Input.wasPressed(k)))) return;
  if (fromMenu) startStage(GAME.stageMenu.findIndex((s) => s.id === S.stageEntry.id)); // 같은 스테이지를 새로: 스킬 초기화·방 새로 뽑기·갈래 선택
  else resetRun(); // 테스트 주소(?level=)로 시작한 판은 그 자리에서 처음부터
}

// ---- 상자·문·방 클리어 ----

// 상자(chest.js): 적을 모두 처치한 방에서 상자 위에 서서 ↑ 를 누르면 열려 증강 3택1 창이 뜬다 (문은 상자를 열어야 열림)
export function tryOpenChest() {
  const c = chestInReach(S.world, S.player);
  if (!c || !enemiesCleared() || !Input.wasPressed('ArrowUp')) return;
  c.opened = true;
  S.effects.addTipHit(c.x + c.w / 2, c.y);
  playSfx('tipHit');
  const r = chestChoices(S.skillTree); // 없으면 빈 상자
  if (r) openChoice(r.choices, r.heading);
}

// 문이 있는 맵: 적을 모두 잡고 상자를 열면 문이 열리고, 열린 문에 닿으면 다음 방
function updateDoors() {
  if (!doorsOpen()) return;
  const p = S.player;
  const b = { x: p.x, y: p.y, w: p.w, h: p.h };
  if (S.world.doors.some((d) => overlaps(b, d))) {
    nextRoom();
    p.respawn(S.world.spawn.x, S.world.spawn.y);
    S.snapCamera(); // 새 방의 시작 위치로 카메라를 바로 맞춤
    S.projectiles.list = [];
    S.bindPull.state = null;
  }
}

export function updateRoomClear(dt) {
  if (S.world.doors.length) return updateDoors();
  if (S.clearTimer < 0) {
    if (S.enemies.every((e) => !e.alive)) S.clearTimer = SKILLS.roomClearDelay;
    return;
  }
  S.clearTimer -= dt;
  if (S.clearTimer > 0) return;
  S.clearTimer = -1;
  // 프로토타입에서는 스킬을 트리 화면(K)에서 직접 고르므로 선택 창을 끌 수 있다 (skills.json pickOnRoomClear)
  if (!SKILLS.pickOnRoomClear) return nextRoom();
  const c = S.skillTree.randomChoices();
  S.choices = c;
  S.selected = 0;
  S.lastTapped = -1;
  if (c.length) S.mode = 'choice';
  else nextRoom(); // 더 배울 스킬이 없으면 바로 다음 방
}
