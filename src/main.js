// 게임 진입점: 객체 생성, 고정 시간 간격 루프, 메뉴(스킬 트리·선택 창)와 방 진행, 카메라, 그리기 순서.
// 세부 처리는 각 모듈에 있다: combat.js(타격 판정), effects.js(이펙트·흔들림), bindChains.js(결박 갈래), hud.js(화면 글자)
import { GAME, LEVELS, PLAYER, SKILLS, DIFFICULTY } from './data/index.js';
import { Input } from './input.js';
import { World } from './world.js';
import { overlaps } from './physics.js';
import { Player } from './player.js';
import { Enemy } from './enemy.js';
import { SkillTree } from './skills.js';
import { drawChoicePanel, drawTreePanel, hitTestTree, hitTestChoice } from './skillUI.js';
import { setupTouchControls, setTouchPanelOpen } from './touch.js';
import { playSfx } from './audio.js';
import { Effects } from './effects.js';
import { resolveCombat } from './combat.js';
import { installBindHooks, updateTethers, drawBindChains } from './bindChains.js';
import { BindPull } from './bindPull.js';
import { Projectiles } from './projectiles.js';
import { TagEffects } from './tagEffects.js';
import { drawHUD, drawVersion } from './hud.js';
import { drawHudSlots, trackHudMouse } from './hudSlots.js';
import { chestInReach, drawChests, drawDoorHint, chestChoices } from './chest.js';
import { stageRoomOrder } from './random.js';
import { drawMenu, drawStageIntro, startButtonRect, stageButtonRect, hitRect } from './menuUI.js';

const VERSION = __APP_VERSION__; // package.json 의 version (vite.config.js 에서 넣어 줌)
document.title = `newgame v${VERSION}`;
const canvas = document.getElementById('game');
const isTouch = setupTouchControls(); // 터치 기기(또는 ?touch=1)에서 화면 버튼 표시
const ctx = canvas.getContext('2d');

// 맵: 기본은 결박 시험장. 주소에 ?level=level1 을 붙이면 예전 시험장 (회귀 재생용)
DIFFICULTY.level = Math.max(0, Math.min(DIFFICULTY.levels.length - 1, Number(new URLSearchParams(location.search).get('difficulty')) || 0)); // ?difficulty=N
const levelParam = new URLSearchParams(location.search).get('level');
let roomList = GAME.stages[levelParam] ?? null; // ?level=stage1 이면 방 조각을 차례로 (문으로 다음 방)
let roomIndex = 0;
const world = new World(roomList ? LEVELS[roomList[0]] : (LEVELS[levelParam] ?? LEVELS.bind));
const skillTree = new SkillTree(PLAYER);
const player = new Player(world.spawn.x, world.spawn.y, skillTree.stats);
const enemies = world.enemySpawns.map((pos) => new Enemy(pos.type, pos));
Enemy.target = player; // 돌격형 같은 적이 쫓는 대상
const cam = { x: 0, y: 0, w: canvas.width, h: canvas.height };
const effects = new Effects();
installBindHooks(player, enemies, effects);
const projectiles = new Projectiles(); // 분동 갈래 쳐내기 대상 (P 키로 테스트 발사)
player.projectiles = projectiles;
Enemy.projectiles = projectiles; // 원거리형이 쏘는 탄도 같은 목록 (쳐내기·피격 처리가 같음)


const STEP = GAME.fixedStep; // 고정 시간 간격 물리 (프레임레이트와 무관하게 같은 조작감)
let acc = 0;
let last = performance.now();
const hitstop = { t: 0 }; // 타격 순간 잠깐 멈추는 연출 (combat.js 가 갱신)
const bindPull = new BindPull(player, enemies, effects, hitstop); // 결박 갈래: 팽팽한 줄·끌어모으기
player.bindPull = bindPull;
const tagEffects = new TagEffects(player, enemies, effects, hitstop); // 태그 공명 효과 (번개·불·얼음·구속·처형)

// 게임 모드: 'menu'(시작 화면·스테이지 선택) | 'intro'(스테이지 이름 배너, 그동안 정지) | 'play' | 'choice'(방 클리어 후 스킬 고르기) | 'tree'(스킬 트리 보기)
// 주소에 ?level= 이 있으면 메뉴 없이 바로 시작 (회귀 재생·테스트용)
let mode = levelParam ? 'play' : 'menu';
let menuPage = 'title'; // 'title' | 'select'
let menuCursor = 0;
let intro = null; // { name, sub, t, total }
let introEnabled = false; // 메뉴에서 시작한 판만 배너를 띄운다 (?level= 로 바로 시작한 판은 테스트용이라 멈추지 않음)
let stageEntry = GAME.stageMenu.find((s) => s.id === (levelParam ?? 'bind')) ?? { name: levelParam, sub: '' }; // 지금 하고 있는 스테이지 (배너의 큰 제목)
let room = 1;
let clearTimer = -1; // 적을 모두 처치한 뒤 선택 창이 뜨기까지 남은 시간
let choices = [];
let choiceHeading = null; // 상자에서 연 선택 창의 제목 { title, sub }
let stagePicks = 0; // 스테이지 시작 갈래 선택이 남은 횟수 (game.json stageStartPicks)
let chestChoice = false; // 선택 창이 상자·스테이지 시작 선택에서 열린 것이면 true (고른 뒤 다음 방으로 넘어가지 않고 플레이로 돌아감)
let selected = 0;
let lastTapped = -1; // 선택 창에서 방금 탭한 카드 (한 번 더 탭하면 확정)
let treeCursor = 0; // 스킬 트리 화면에서 키보드로 고른 스킬 순서
let treePage = 0; // 스킬 트리 화면 페이지 (0 무기·이동 트리, 1 공용 증강 태그). T 로 바꾼다
let pendingClick = null; // 캔버스 좌표로 바꾼 마우스 클릭

const hudMouse = trackHudMouse(canvas); // 하단 HUD 툴팁용 마우스 위치
canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  pendingClick = { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
});

function applySkills() {
  player.stats = skillTree.stats;
}

// ---- 메뉴와 방 진행 ----

// 스킬 트리 화면 (테스트용): 클릭 또는 ↑↓ + Enter 로 배우기/해제, Q 로 무기 바꾸기
function updateTree() {
  if (Input.wasPressed('KeyT')) {
    treePage = 1 - treePage;
    treeCursor = 0;
  }
  const ids = skillTree.orderedIds(treePage);
  if (Input.wasPressed('ArrowDown') || Input.wasPressed('ArrowRight')) treeCursor = (treeCursor + 1) % ids.length;
  if (Input.wasPressed('ArrowUp') || Input.wasPressed('ArrowLeft')) treeCursor = (treeCursor + ids.length - 1) % ids.length;
  if (['Enter', 'Space', 'KeyX'].some((k) => Input.wasPressed(k))) {
    skillTree.toggle(ids[treeCursor]);
    applySkills();
  }
  if (Input.wasPressed('KeyQ')) {
    // 테스트용 무기 바꾸기 (사슬 ↔ 검)
    skillTree.setWeapon(skillTree.weapon === 'chain' ? 'sword' : 'chain');
    player.attackTimer = 0;
    player.pullChain.cancel();
    applySkills();
  }
  if (pendingClick) {
    const id = hitTestTree(skillTree, pendingClick.x, pendingClick.y, treePage);
    if (id) {
      treeCursor = ids.indexOf(id);
      skillTree.toggle(id);
      applySkills();
    }
  }
  pendingClick = null;
}

// ---- 시작 화면과 스테이지 시작 ----

function updateMenu() {
  const confirm = ['Enter', 'Space', 'KeyX'].some((k) => Input.wasPressed(k));
  const click = pendingClick;
  pendingClick = null;
  if (menuPage === 'title') {
    if (confirm || (click && hitRect(startButtonRect(canvas), click))) menuPage = 'select';
    return;
  }
  const n = GAME.stageMenu.length;
  if (Input.wasPressed('ArrowDown')) menuCursor = (menuCursor + 1) % n;
  if (Input.wasPressed('ArrowUp')) menuCursor = (menuCursor + n - 1) % n;
  if (Input.wasPressed('Escape')) menuPage = 'title';
  if (click) {
    const i = GAME.stageMenu.findIndex((_, k) => hitRect(stageButtonRect(canvas, k), click));
    if (i >= 0) return startStage(i);
  }
  if (confirm) startStage(menuCursor);
}

// 스테이지 이름(큰 제목) + 맵 이름(작은 소제목) 배너. 배너 동안 적·플레이어는 멈춘다 (갑작스러운 공격 방지)
// 스테이지를 시작할 때와 다음 방으로 넘어갈 때마다 띄운다. 방 조각 목록이면 소제목은 그 방의 이름(game.json roomNames)
function showIntro() {
  if (!introEnabled) { mode = 'play'; return; }
  const sub = roomList ? GAME.roomNames[roomList[roomIndex]] : stageEntry.sub;
  intro = { name: stageEntry.name, sub, t: GAME.stageIntroTime, total: GAME.stageIntroTime };
  mode = 'intro';
}

// 고른 스테이지로 새 판을 시작하고, 배너를 띄운다
function startStage(i) {
  const s = GAME.stageMenu[i];
  stageEntry = s;
  introEnabled = true;
  roomList = GAME.stages[s.id] ? stageRoomOrder(GAME.stages[s.id], GAME.stageFirstRoom[s.id]) : null; // 첫 방은 고정, 나머지 순서는 판마다 무작위
  roomIndex = 0;
  skillTree.reset();
  applySkills();
  loadMap(roomList ? LEVELS[roomList[0]] : LEVELS[s.id]);
  player.respawn(world.spawn.x, world.spawn.y);
  projectiles.list = [];
  bindPull.state = null;
  room = 1;
  clearTimer = -1;
  updateCamera(1 / GAME.cameraFollow); // 배율 1 = 플레이어 위치로 바로 맞춤
  stagePicks = roomList ? GAME.stageStartPicks : 0; // 방 조각으로 이어지는 실제 스테이지만 (테스트 맵 제외)
  showIntro();
}

// 한 판 초기화 (죽음 대신 R). 스킬도 모두 사라진다
function resetRun() {
  skillTree.reset();
  applySkills();
  room = 1;
  if (roomList && introEnabled) roomList = stageRoomOrder(GAME.stages[stageEntry.id], GAME.stageFirstRoom[stageEntry.id]); // 처음부터 다시: 나머지 순서를 새로 섞음
  world.chests.forEach((c) => { c.opened = false; });
  if (roomList) loadRoom(0);
  player.respawn(world.spawn.x, world.spawn.y);
  enemies.forEach((e) => e.reset());
  projectiles.list = [];
  bindPull.state = null;
  room = 1;
  clearTimer = -1;
  mode = 'play';
  if (introEnabled && roomList) {
    stagePicks = GAME.stageStartPicks; // 처음부터 다시 하면 스테이지 시작 갈래 선택도 다시
    openStagePick();
  }
}

// 방 조각 i 를 불러온다: 맵·적을 제자리에서 바꾼다 (다른 모듈이 enemies 배열을 들고 있어서 새로 만들지 않음)
function loadMap(rows) {
  world.load(rows);
  enemies.length = 0;
  enemies.push(...world.enemySpawns.map((pos) => new Enemy(pos.type, pos)));
}
function loadRoom(i) {
  roomIndex = i;
  loadMap(LEVELS[roomList[i]]);
}

function nextRoom() {
  room++;
  // 방 조각 목록이면 다음 조각을 불러옴 (끝나면 처음으로. 스테이지 종료 연출은 아직 없음)
  if (roomList) loadRoom((roomIndex + 1) % roomList.length);
  else {
    enemies.forEach((e) => e.reset());
    world.chests.forEach((c) => { c.opened = false; });
  }
  showIntro();
}

// 스테이지 시작 갈래 선택 (설계안 '런 진행·갈래 선택 규칙'): 스테이지가 시작될 때마다 무기 갈래를 하나 골라 그 갈래의 다음 단계를 받는다
function openStagePick() {
  const c = skillTree.branchChoices();
  if (!c.length) { stagePicks = 0; mode = 'play'; return; }
  choices = c;
  choiceHeading = { title: '갈래 선택', sub: '무기 갈래를 하나 고르세요 (그 갈래의 다음 단계를 받아요)' };
  selected = 0;
  lastTapped = -1;
  chestChoice = true;
  mode = 'choice';
}

function pickSkill(i) {
  const s = choices[i];
  if (!s) return;
  skillTree.learn(s.id);
  applySkills();
  if (stagePicks > 0 && --stagePicks > 0) return openStagePick(); // 이번 스테이지 시작에 고를 갈래가 더 남음
  if (chestChoice) {
    chestChoice = false;
    mode = 'play';
  } else nextRoom();
}

function updateChoice() {
  // 터치·마우스: 카드를 탭하면 선택 표시, 같은 카드를 한 번 더 탭하면 확정 (실수로 누르는 것을 막음)
  if (pendingClick) {
    const i = hitTestChoice(choices.length, pendingClick.x, pendingClick.y);
    pendingClick = null;
    if (i >= 0) {
      if (i === selected && lastTapped === i) return pickSkill(i);
      selected = i;
      lastTapped = i;
    }
  }
  for (let i = 0; i < choices.length; i++) if (Input.wasPressed(`Digit${i + 1}`)) return pickSkill(i);
  if (Input.wasPressed('ArrowLeft')) selected = (selected + choices.length - 1) % choices.length;
  if (Input.wasPressed('ArrowRight')) selected = (selected + 1) % choices.length;
  if (['Enter', 'Space', 'KeyX'].some((k) => Input.wasPressed(k))) pickSkill(selected);
}

// 상자(chest.js): 적을 모두 처치한 방에서 상자 위에 서서 ↑ 를 누르면 열려 스킬 3택1 창이 뜬다 (문은 상자를 열지 않아도 지나갈 수 있음)
function tryOpenChest() {
  const c = chestInReach(world, player);
  if (!c || !enemiesCleared() || !Input.wasPressed('ArrowUp')) return;
  c.opened = true;
  effects.addTipHit(c.x + c.w / 2, c.y);
  playSfx('tipHit');
  const r = chestChoices(skillTree); // 없으면 빈 상자
  if (!r) return;
  choices = r.choices;
  choiceHeading = r.heading;
  selected = 0;
  lastTapped = -1;
  chestChoice = true;
  mode = 'choice';
}

// 문이 있는 맵: 적을 모두 잡으면 문이 열리고, 열린 문에 닿으면 다음 방
function enemiesCleared() { return enemies.every((e) => !e.alive); }
// 문은 적을 모두 처치하고, 방에 상자가 있으면 그 상자도 열어야 열린다
function doorsOpen() { return enemiesCleared() && world.chests.every((c) => c.opened); }
function updateDoors() {
  if (!doorsOpen()) return;
  const b = { x: player.x, y: player.y, w: player.w, h: player.h };
  if (world.doors.some((d) => overlaps(b, d))) {
    nextRoom();
    player.respawn(world.spawn.x, world.spawn.y);
    updateCamera(1 / GAME.cameraFollow); // 새 방의 시작 위치로 카메라를 바로 맞춤
    projectiles.list = [];
    bindPull.state = null;
  }
}

function updateRoomClear(dt) {
  if (world.doors.length) return updateDoors();
  if (clearTimer < 0) {
    if (enemies.every((e) => !e.alive)) clearTimer = SKILLS.roomClearDelay;
    return;
  }
  clearTimer -= dt;
  if (clearTimer > 0) return;
  clearTimer = -1;
  // 프로토타입에서는 스킬을 트리 화면(K)에서 직접 고르므로 선택 창을 끌 수 있다 (skills.json pickOnRoomClear)
  if (!SKILLS.pickOnRoomClear) return nextRoom();
  choices = skillTree.randomChoices();
  selected = 0;
  lastTapped = -1;
  if (choices.length) mode = 'choice';
  else nextRoom(); // 더 배울 스킬이 없으면 바로 다음 방
}

// ---- 한 프레임 진행 ----

function update(dt) {
  // 히트스톱 중에는 게임을 멈추되 입력은 지우지 않는다 (멈춘 사이 누른 키가 사라지지 않게)
  if (hitstop.t > 0) {
    hitstop.t -= dt;
    return;
  }

  if (mode === 'menu') {
    updateMenu();
    return Input.endFrame();
  }
  if (mode === 'intro') {
    intro.t -= dt;
    if (intro.t <= 0) {
      mode = 'play';
      if (stagePicks > 0) openStagePick(); // 배너가 끝나면 스테이지 시작 갈래 선택
    }
    pendingClick = null;
    return Input.endFrame();
  }

  if (Input.wasPressed('KeyK') && mode !== 'choice') mode = mode === 'tree' ? 'play' : 'tree';
  if (mode === 'tree') {
    updateTree();
    return Input.endFrame();
  }
  if (mode === 'choice') {
    updateChoice();
    pendingClick = null;
    return Input.endFrame();
  }
  pendingClick = null;

  if (Input.wasPressed('KeyR')) resetRun();
  if (Input.wasPressed('Escape')) { mode = 'menu'; menuPage = 'select'; return Input.endFrame(); } // 스테이지 다시 고르기

  player.update(dt, world, enemies);
  for (const e of enemies) e.update(dt, world);
  if (Input.wasPressed('KeyP')) projectiles.fireTest(player, enemies); // 테스트용 투사체
  bindPull.update(dt);
  tagEffects.update(dt);
  projectiles.update(dt, player, enemies, world, hitstop);
  resolveCombat(player, enemies, effects, hitstop);
  tryOpenChest();
  updateRoomClear(dt);

  if (player.spawnPuff) {
    effects.addPuff(player.x + player.w / 2, player.y + player.h);
    player.spawnPuff = false;
  }
  updateTethers(player, enemies);
  effects.update(dt);

  // 구멍으로 떨어지면 리스폰
  if (player.y > world.pixelHeight + GAME.fallRespawnMargin) player.respawn(world.spawn.x, world.spawn.y);
  updateCamera(dt);

  Input.endFrame();
}

// 카메라: 플레이어를 부드럽게 따라감
function updateCamera(dt) {
  const targetX = player.x + player.w / 2 - cam.w / 2;
  const targetY = player.y + player.h / 2 - cam.h / 2;
  cam.x += (targetX - cam.x) * Math.min(1, GAME.cameraFollow * dt);
  cam.y += (targetY - cam.y) * Math.min(1, GAME.cameraFollow * dt);
  cam.x = clamp(cam.x, 0, Math.max(0, world.pixelWidth - cam.w));
  cam.y = clamp(cam.y, 0, Math.max(0, world.pixelHeight - cam.h));
}

// ---- 그리기 ----

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const [sx, sy] = effects.shakeOffset();
  const view = { x: Math.round(cam.x + sx), y: Math.round(cam.y + sy), w: cam.w, h: cam.h };
  world.draw(ctx, view, world.doors.length && doorsOpen());
  drawChests(ctx, view, world, player, enemiesCleared(), performance.now() / 1000);
  drawDoorHint(ctx, view, world, player, enemiesCleared());
  effects.drawUnder(ctx, view);
  for (const e of enemies) e.draw(ctx, view);
  drawBindChains(ctx, view, player, enemies, effects.transfers);
  bindPull.draw(ctx, view);
  projectiles.draw(ctx, view);
  player.draw(ctx, view);
  effects.drawOver(ctx, view);
  drawHUD(ctx, canvas, { player, enemies, skillTree, room, isTouch });
  drawHudSlots(ctx, canvas, player, isTouch ? null : hudMouse(), isTouch);
}

function renderOverlay() {
  if (isTouch) setTouchPanelOpen(mode !== 'play');
  if (mode === 'choice') drawChoicePanel(ctx, choices, selected, skillTree, room, chestChoice ? choiceHeading : undefined, isTouch);
  else if (mode === 'intro') drawStageIntro(ctx, canvas, intro);
  else if (mode === 'tree') drawTreePanel(ctx, skillTree, skillTree.orderedIds(treePage)[treeCursor], treePage);
}

let devPaused = false; // 개발 전용: 자동 테스트가 프레임을 직접 진행시킬 때 실시간 루프를 멈춘다

function frame(now) {
  acc += Math.min(GAME.maxFrameTime, (now - last) / 1000);
  last = now;
  if (devPaused) acc = 0;
  while (acc >= STEP) {
    update(STEP);
    acc -= STEP;
  }
  if (mode === 'menu') drawMenu(ctx, canvas, menuPage, menuCursor);
  else render();
  drawVersion(ctx, canvas, VERSION);
  if (mode !== 'menu') renderOverlay();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// 개발 서버에서만 디버깅/자동 테스트용으로 상태를 노출 (배포 빌드에는 포함되지 않음)
if (import.meta.env.DEV) {
  window.__game = {
    playSfx, player, enemies, world, effects, skillTree, Input, projectiles, bindPull, tagEffects,
    get mode() { return mode; }, get roomOrder() { return roomList; }, get room() { return room; }, get choices() { return choices; },
    get hitstop() { return hitstop.t; },
    // 자동 테스트용: 실시간 루프를 멈추고 고정 시간 간격으로 n 번 진행 (같은 입력이면 항상 같은 결과)
    pause(on = true) { devPaused = on; },
    tick(n = 1) { for (let i = 0; i < n; i++) update(STEP); },
  };
}
