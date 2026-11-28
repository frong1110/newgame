// 화면 입력 처리: 시작 메뉴(게임 시작 → 스테이지 선택)와 스킬 트리 화면(테스트용). 상태는 gameState.js 의 S, 그리기는 menuUI.js·skillUI.js.
import { GAME } from './data/index.js';
import { S, applySkills } from './gameState.js';
import { Input } from './input.js';
import { hitTestTree } from './skillUI.js';
import { startButtonRect, stageButtonRect, hitRect } from './menuUI.js';
import { startStage } from './run.js';

// 시작 화면: Enter/Space/X/클릭으로 스테이지 선택으로, ↑↓ + Enter 또는 클릭으로 스테이지 시작, Esc 로 뒤로
export function updateMenu() {
  const confirm = ['Enter', 'Space', 'KeyX'].some((k) => Input.wasPressed(k));
  const click = S.pendingClick;
  S.pendingClick = null;
  if (S.menuPage === 'title') {
    if (confirm || (click && hitRect(startButtonRect(S.canvas), click))) S.menuPage = 'select';
    return;
  }
  const n = GAME.stageMenu.length;
  if (Input.wasPressed('ArrowDown')) S.menuCursor = (S.menuCursor + 1) % n;
  if (Input.wasPressed('ArrowUp')) S.menuCursor = (S.menuCursor + n - 1) % n;
  if (Input.wasPressed('Escape')) S.menuPage = 'title';
  if (click) {
    const i = GAME.stageMenu.findIndex((_, k) => hitRect(stageButtonRect(S.canvas, k), click));
    if (i >= 0) return startStage(i);
  }
  if (confirm) startStage(S.menuCursor);
}

// 스킬 트리 화면 (테스트용): 클릭 또는 ↑↓ + Enter 로 배우기/해제, Q 로 무기 바꾸기, T 로 페이지 바꾸기
export function updateTree() {
  const { skillTree, player } = S;
  if (Input.wasPressed('KeyT')) {
    S.treePage = 1 - S.treePage;
    S.treeCursor = 0;
  }
  const ids = skillTree.orderedIds(S.treePage);
  if (Input.wasPressed('ArrowDown') || Input.wasPressed('ArrowRight')) S.treeCursor = (S.treeCursor + 1) % ids.length;
  if (Input.wasPressed('ArrowUp') || Input.wasPressed('ArrowLeft')) S.treeCursor = (S.treeCursor + ids.length - 1) % ids.length;
  if (['Enter', 'Space', 'KeyX'].some((k) => Input.wasPressed(k))) {
    skillTree.toggle(ids[S.treeCursor]);
    applySkills();
  }
  if (Input.wasPressed('KeyQ')) {
    // 테스트용 무기 바꾸기 (사슬 ↔ 검)
    skillTree.setWeapon(skillTree.weapon === 'chain' ? 'sword' : 'chain');
    player.attackTimer = 0;
    player.pullChain.cancel();
    applySkills();
  }
  if (S.pendingClick) {
    const id = hitTestTree(skillTree, S.pendingClick.x, S.pendingClick.y, S.treePage);
    if (id) {
      S.treeCursor = ids.indexOf(id);
      skillTree.toggle(id);
      applySkills();
    }
  }
  S.pendingClick = null;
}
