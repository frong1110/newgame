// 게임 진입점: 객체 생성, 고정 시간 간격 루프, 한 프레임 진행, 카메라, 그리기 순서.
// 세부 처리는 각 모듈에 있다: combat.js(타격 판정), effects.js(이펙트·흔들림), bindChains.js(결박 갈래), hud.js(화면 글자),
// run.js(스테이지·방 진행, 선택 창, 상자, 문), screens.js(시작 메뉴·스킬 트리 입력), gameState.js(공유 상태 S)
import { GAME, LEVELS, PLAYER, DIFFICULTY } from './data/index.js';
import { S } from './gameState.js';
import { Input } from './input.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Enemy } from './enemy.js';
import { SkillTree } from './skills.js';
import { drawChoicePanel, drawTreePanel } from './skillUI.js';
import { drawStatusPanel, scrollStatus, resetStatusScroll } from './statusUI.js';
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
import { drawChests, drawDoorHint } from './chest.js';
import { drawMenu, drawStageIntro, drawGameOver } from './menuUI.js';
import { enemiesCleared, doorsOpen, resetRun, updateIntro, updateChoice, tryOpenChest, updateRoomClear, enterGameOver, updateGameOver } from './run.js';
import { updateMenu, updateTree } from './screens.js';

const VERSION = __APP_VERSION__; // package.json 의 version (vite.config.js 에서 넣어 줌)
document.title = `newgame v${VERSION}`;
const canvas = document.getElementById('game');
const isTouch = setupTouchControls(); // 터치 기기(또는 ?touch=1)에서 화면 버튼 표시
const ctx = canvas.getContext('2d');

// 맵: 기본은 결박 시험장. 주소에 ?level=level1 을 붙이면 예전 시험장 (회귀 재생용), ?level=stage1 이면 방 조각을 차례로 (문으로 다음 방)
DIFFICULTY.level = Math.max(0, Math.min(DIFFICULTY.levels.length - 1, Number(new URLSearchParams(location.search).get('difficulty')) || 0)); // ?difficulty=N
const levelParam = new URLSearchParams(location.search).get('level');
const roomList = GAME.stages[levelParam] ?? null;
const world = new World(roomList ? LEVELS[roomList[0]] : (LEVELS[levelParam] ?? LEVELS.bind));
const skillTree = new SkillTree(PLAYER);
const player = new Player(world.spawn.x, world.spawn.y, skillTree.stats);
const enemies = world.enemySpawns.map((pos) => new Enemy(pos.type, pos));
Enemy.target = player; // 돌격형 같은 적이 쫓는 대상
// 카메라: 화면 아래 uiBandHeight(80px) 띠는 하단 HUD(슬롯·하트) 자리로 비우고 선으로 구분해 몹이 가려지지 않게 한다. 세로 시야는 그 위 나머지. 시야보다 높은 방은 플레이어를 따라 위아래로 움직이고, 낮은 방은 바닥이 띠에 붙는다
const cam = { x: 0, y: 0, w: canvas.width, h: canvas.height - GAME.uiBandHeight };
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

const hudMouse = trackHudMouse(canvas); // 마우스 위치 (하단 HUD 툴팁, 선택 창 호버)

// 공유 상태: 주소에 ?level= 이 있으면 메뉴 없이 바로 시작 (회귀 재생·테스트용)
Object.assign(S, {
  mode: levelParam ? 'play' : 'menu',
  canvas, world, player, enemies, skillTree, projectiles, bindPull, effects, tagEffects,
  snapCamera: () => updateCamera(1 / GAME.cameraFollow), // 배율 1 = 플레이어 위치로 바로 맞춤
  getMouse: hudMouse,
  roomList,
  stageEntry: GAME.stageMenu.find((s) => s.id === (levelParam ?? 'bind')) ?? { name: levelParam, sub: '' },
});

canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  S.pendingClick = { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height, touch: e.pointerType === 'touch' };
});

// 상태 창(Tab) 증강 목록 스크롤: 마우스 휠, 터치 세로 드래그 (키보드 ↑↓ 는 update 에서)
let wheelAcc = 0, dragY = null;
canvas.addEventListener('wheel', (e) => {
  if (S.mode !== 'status') return;
  e.preventDefault();
  wheelAcc += e.deltaY;
  const steps = Math.trunc(wheelAcc / 40);
  if (steps) { scrollStatus(steps, skillTree.augments.length); wheelAcc -= steps * 40; }
}, { passive: false });
canvas.addEventListener('pointerdown', (e) => { if (S.mode === 'status') dragY = e.clientY; });
canvas.addEventListener('pointermove', (e) => {
  if (S.mode !== 'status' || dragY == null || e.pointerType !== 'touch') return;
  const steps = Math.trunc((dragY - e.clientY) / 30); // 위로 끌면 아래 항목
  if (steps) { scrollStatus(steps, skillTree.augments.length); dragY = e.clientY; }
});
window.addEventListener('pointerup', () => { dragY = null; });

// ---- 한 프레임 진행 ----

function update(dt) {
  // 히트스톱 중에는 게임을 멈추되 입력은 지우지 않는다 (멈춘 사이 누른 키가 사라지지 않게)
  if (hitstop.t > 0) {
    hitstop.t -= dt;
    return;
  }

  if (S.mode === 'menu') {
    updateMenu();
    return Input.endFrame();
  }
  if (S.mode === 'intro') {
    updateIntro(dt);
    S.pendingClick = null;
    return Input.endFrame();
  }

  if (S.mode === 'gameover') {
    updateGameOver(dt);
    return Input.endFrame();
  }

  // Tab: 증강·스탯 창 (플레이 중에만 열고, 열려 있으면 Tab 이나 Esc 로 닫음)
  if (Input.wasPressed('Tab') && (S.mode === 'play' || S.mode === 'status')) {
    S.mode = S.mode === 'play' ? 'status' : 'play';
    if (S.mode === 'status') resetStatusScroll();
  }
  if (S.mode === 'status') {
    if (Input.wasPressed('ArrowDown')) scrollStatus(1, skillTree.augments.length);
    if (Input.wasPressed('ArrowUp')) scrollStatus(-1, skillTree.augments.length);
    if (Input.wasPressed('Escape')) S.mode = 'play';
    return Input.endFrame();
  }
  if (Input.wasPressed('KeyK') && S.mode !== 'choice') S.mode = S.mode === 'tree' ? 'play' : 'tree';
  if (S.mode === 'tree') {
    updateTree();
    return Input.endFrame();
  }
  if (S.mode === 'choice') {
    updateChoice();
    S.pendingClick = null;
    return Input.endFrame();
  }
  S.pendingClick = null;

  if (Input.wasPressed('KeyR')) resetRun();
  if (Input.wasPressed('Escape')) { S.mode = 'menu'; S.menuPage = 'select'; return Input.endFrame(); } // 스테이지 다시 고르기

  player.update(dt, world, enemies);
  for (const e of enemies) e.update(dt, world);
  if (Input.wasPressed('KeyP')) projectiles.fireTest(player, enemies); // 테스트용 투사체
  bindPull.update(dt);
  tagEffects.update(dt);
  projectiles.update(dt, player, enemies, world, hitstop);
  resolveCombat(player, enemies, effects, hitstop);
  tryOpenChest();
  updateRoomClear(dt);
  if (player.hp <= 0 && S.mode === 'play') enterGameOver(); // 체력 0 = 게임 오버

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
  cam.y = world.pixelHeight < cam.h ? world.pixelHeight - cam.h : clamp(cam.y, 0, world.pixelHeight - cam.h); // 낮은 방은 바닥을 시야 아래(HUD 띠 위)에 붙임
}

// ---- 그리기 ----

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const [sx, sy] = effects.shakeOffset();
  const view = { x: Math.round(cam.x + sx), y: Math.round(cam.y + sy), w: cam.w, h: cam.h };
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, cam.h); // 월드는 시야 띠 안에만 그린다 (아래는 HUD 자리)
  ctx.clip();
  world.draw(ctx, view, world.doors.length && doorsOpen());
  drawChests(ctx, view, world, player, enemiesCleared(), performance.now() / 1000);
  drawDoorHint(ctx, view, world, player, enemiesCleared());
  effects.drawUnder(ctx, view);
  tagEffects.draw(ctx, view);
  for (const e of enemies) e.draw(ctx, view);
  drawBindChains(ctx, view, player, enemies, effects.transfers);
  bindPull.draw(ctx, view);
  projectiles.draw(ctx, view);
  player.draw(ctx, view);
  effects.drawOver(ctx, view);
  ctx.restore();
  ctx.fillStyle = '#0b1018'; // 하단 UI 띠: 배경 + 경계선
  ctx.fillRect(0, cam.h, canvas.width, canvas.height - cam.h);
  ctx.fillStyle = '#6b7f9e';
  ctx.fillRect(0, cam.h, canvas.width, 2);
  drawHUD(ctx, canvas, { player, enemies, skillTree, room: S.room, isTouch });
  drawHudSlots(ctx, canvas, player, isTouch || S.mode !== 'play' ? null : hudMouse(), isTouch); // 창이 열려 있으면 슬롯 툴팁을 끔
}

function renderOverlay() {
  if (isTouch) setTouchPanelOpen(S.mode !== 'play');
  canvas.style.cursor = S.mode === 'choice' && S.hoverIdx >= 0 ? 'pointer' : ''; // 카드 위에서는 손가락 커서
  if (S.mode === 'choice') drawChoicePanel(ctx, S.choices, S.selected, skillTree, S.room, S.chestChoice ? S.choiceHeading : undefined, isTouch, S.hoverIdx, hudMouse());
  else if (S.mode === 'intro') drawStageIntro(ctx, canvas, S.intro);
  else if (S.mode === 'gameover') drawGameOver(ctx, canvas, S.gameOver, GAME.gameOverDelay, S.introEnabled);
  else if (S.mode === 'status') drawStatusPanel(ctx, player, skillTree, hudMouse());
  else if (S.mode === 'tree') drawTreePanel(ctx, skillTree, skillTree.orderedIds(S.treePage)[S.treeCursor], S.treePage);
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
  if (S.mode === 'menu') drawMenu(ctx, canvas, S.menuPage, S.menuCursor);
  else render();
  drawVersion(ctx, canvas, VERSION);
  if (S.mode !== 'menu') renderOverlay();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// 개발 서버에서만 디버깅/자동 테스트용으로 상태를 노출 (배포 빌드에는 포함되지 않음)
if (import.meta.env.DEV) {
  window.__game = {
    playSfx, player, enemies, world, effects, skillTree, Input, projectiles, bindPull, tagEffects,
    get mode() { return S.mode; }, get roomOrder() { return S.roomList; }, get room() { return S.room; }, get choices() { return S.choices; }, get hoverIdx() { return S.hoverIdx; }, get selected() { return S.selected; },
    get hitstop() { return hitstop.t; },
    // 자동 테스트용: 실시간 루프를 멈추고 고정 시간 간격으로 n 번 진행 (같은 입력이면 항상 같은 결과)
    pause(on = true) { devPaused = on; },
    tick(n = 1) { for (let i = 0; i < n; i++) update(STEP); },
  };
}
