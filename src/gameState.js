// 게임 전체가 공유하는 상태. main.js 가 핵심 객체(world, player 등)를 채우고,
// run.js(스테이지·방 진행, 선택 창, 상자, 문)와 screens.js(시작 메뉴, 스킬 트리 화면)가 읽고 쓴다.
export const S = {
  // 게임 모드: 'status'(Tab 증강·스탯 창) | 'menu'(시작 화면·스테이지 선택) | 'gameover'(체력 0 → 게임 오버 화면, 정지) | 'intro'(스테이지 이름 배너, 그동안 정지) | 'play' | 'choice'(스킬·갈래·증강 고르기) | 'tree'(스킬 트리 보기)
  mode: 'play',

  // 핵심 객체 (main.js 가 만들어 채운다)
  canvas: null,
  world: null,
  player: null,
  enemies: null, // 다른 모듈이 같은 배열을 들고 있으므로 새로 만들지 않고 제자리에서 바꾼다
  skillTree: null,
  projectiles: null,
  bindPull: null,
  effects: null,
  tagEffects: null,
  snapCamera: () => {}, // 카메라를 플레이어 위치로 바로 맞춘다 (main.js 가 채움)

  // 스테이지·방 진행
  roomList: null, // 방 조각 id 순서 (방 조각으로 이어지는 스테이지만, 아니면 null)
  roomIndex: 0,
  room: 1, // 이번 판에서 몇 번째 방인지
  clearTimer: -1, // 적을 모두 처치한 뒤 선택 창이 뜨기까지 남은 시간
  stageEntry: null, // 지금 하고 있는 스테이지 (배너의 큰 제목)
  introEnabled: false, // 메뉴에서 시작한 판만 배너를 띄운다 (?level= 로 바로 시작한 판은 테스트용이라 멈추지 않음)
  intro: null, // { name, sub, t, total }
  gameOver: null, // { t(흐른 시간), room(도달한 방 번호) }
  stagePicks: 0, // 스테이지 시작 갈래 선택이 남은 횟수 (game.json stageStartPicks)

  // 선택 창
  choices: [],
  choiceHeading: null, // 상자·스테이지 시작 선택 창의 제목 { title, sub }
  chestChoice: false, // 선택 창이 상자·스테이지 시작 선택에서 열린 것이면 true (고른 뒤 다음 방으로 넘어가지 않고 플레이로 돌아감)
  selected: 0,
  lastTapped: -1, // 선택 창에서 방금 탭한 카드 (터치는 한 번 더 탭하면 확정)
  hoverIdx: -1, // 선택 창에서 마우스를 올린 카드 (커지는 효과, 없으면 -1)
  getMouse: () => null, // 캔버스 좌표의 마우스 위치를 돌려주는 함수 (main.js 가 채움)

  // 메뉴·트리 화면
  menuPage: 'title', // 'title' | 'select'
  menuCursor: 0,
  treeCursor: 0, // 스킬 트리 화면에서 키보드로 고른 스킬 순서
  treePage: 0, // 스킬 트리 화면 페이지 (0 무기·이동 트리, 1 공용 증강 태그). T 로 바꾼다

  pendingClick: null, // 캔버스 좌표로 바꾼 마우스·터치 클릭
};

// 스킬 트리의 수치를 플레이어에 반영
export function applySkills() {
  S.player.stats = S.skillTree.stats;
}
