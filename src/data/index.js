// 모든 게임 수치·레벨 데이터의 진입점. 코드에서는 여기서만 가져온다.
import player from './player.json';
import game from './game.json';
import enemies from './enemies.json';
import skills from './skills.json';
import tags from './tags.json';
import augments from './augments.json';
import difficulty from './difficulty.json';
import level1 from './levels/level1.txt?raw';
import bind from './levels/bind.txt?raw';
import cells from './levels/cells.txt?raw';
import pit from './levels/pit.txt?raw';
import labor from './levels/labor.txt?raw';
import gallery from './levels/gallery.txt?raw';
import guards from './levels/guards.txt?raw';
import vein from './levels/vein.txt?raw';
import twofloor from './levels/twofloor.txt?raw';
import exec from './levels/exec.txt?raw';

export const PLAYER = player;
export const GAME = game;
export const ENEMIES = enemies;
export const SKILLS = skills;
export const TAGS = tags;
export const AUGMENTS = augments; // 상자 증강 5종 (등급별 효과·확률)
export const DIFFICULTY = difficulty; // 난이도 단계(level)와 단계별 배율. main.js 가 주소의 ?difficulty=N 으로 level 을 정한다
export const LEVELS = {
  level1: level1.trim().split(/\r?\n/), // 기본 시험장 (회귀 재생 기준: ?level=level1)
  bind: bind.trim().split(/\r?\n/), // 결박 갈래 시험장 (기본 맵)
  // 버려진 감옥 방 조각 4개 (문이 있는 방). 한 방만 보려면 ?level=cells 처럼, 차례로 이어서는 ?level=stage1 (game.json 의 stages)
  cells: cells.trim().split(/\r?\n/), // 독방 복도 (근접형)
  pit: pit.trim().split(/\r?\n/), // 철창 통로 (돌격형·근접형·원거리형, 구덩이, 발판)
  labor: labor.trim().split(/\r?\n/), // 노역장 (돌격형·근접형 무리, 오른쪽 구역에 원거리형)
  gallery: gallery.trim().split(/\r?\n/), // 사격 회랑 (원거리형 발판 4단)
  guards: guards.trim().split(/\r?\n/), // 경비 초소 (방패형·자폭형·돌격형)
  vein: vein.trim().split(/\r?\n/), // 결정 광맥 (자폭형 무리)
  twofloor: twofloor.trim().split(/\r?\n/), // 2층 감시대 (발판 2단, 원거리형)
  exec: exec.trim().split(/\r?\n/), // 사형 집행실 (엘리트 사형집행인)
};
