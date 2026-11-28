// 상자 (설계안: 전투 방의 적을 모두 처치하면 상자가 열림. 문은 상자를 열지 않아도 지나갈 수 있음).
// 맵의 'C' 타일. 적이 남아 있으면 잠김, 전멸하면 열 수 있고(가까이서 ↑), 열면 스킬 3택1 창이 뜬다 (main.js).
// 상태는 world.chests = [{ x, y, w, h, opened }] (World.load 가 만들고, 방이 바뀌면 새로 생김)
import { overlaps } from './physics.js';

// 플레이어가 닿아 있는, 아직 안 연 상자 (없으면 undefined)
export function chestInReach(world, player) {
  return world.chests.find((c) => !c.opened && overlaps(player, c));
}

// cleared: 방의 적이 모두 처치됐는지. t: 시간(깜빡임용, 초)
export function drawChests(ctx, cam, world, player, cleared, t) {
  for (const c of world.chests) {
    const x = c.x - cam.x, y = c.y - cam.y;
    const bx = x + 3, by = y + 10, bw = c.w - 6, bh = c.h - 10; // 몸통
    ctx.fillStyle = c.opened ? '#5a4a33' : cleared ? '#c9a227' : '#4a4f5a';
    ctx.fillRect(bx, by, bw, bh);
    // 뚜껑: 열면 위로 젖혀진 모양
    ctx.fillStyle = c.opened ? '#4a3d2a' : cleared ? '#e0bb3a' : '#3a3f4a';
    if (c.opened) ctx.fillRect(bx, by - 8, bw, 5);
    else ctx.fillRect(bx - 1, by - 5, bw + 2, 7);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    if (!c.opened) { // 자물쇠(잠김) / 반짝임(열 수 있음)
      ctx.fillStyle = cleared ? '#fff6c8' : '#8a909c';
      ctx.fillRect(x + c.w / 2 - 2, by + 2, 4, 5);
    }
    if (cleared && !c.opened && Math.floor(t * 3) % 2 === 0) {
      ctx.fillStyle = 'rgba(255,246,200,0.8)';
      ctx.fillRect(x + c.w - 6, by - 8, 3, 3);
    }
    // 안내: 가까이 가면 열기 방법 / 잠김 이유
    if (!c.opened && overlaps(player, c)) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cleared ? '↑ 열기 (증강 선택)' : '잠김 (적을 모두 처치)', x + c.w / 2, y - 6);
      ctx.textAlign = 'left';
    }
  }
}

// 상자를 열었을 때의 선택 창 내용 { choices, heading }: 증강 3택1(공용 증강 트리). 설계안: 전투 방(증강 선택방)의 상자 보상은 증강이고,
// 무기 갈래는 스테이지 시작 때 고른다(main.js). 후보가 없으면 null(빈 상자)
export function chestChoices(skillTree) {
  const choices = skillTree.augmentChoices();
  return choices.length ? { choices, heading: { title: '증강 선택', sub: '증강을 하나 고르세요' } } : null;
}

// 잠긴 문 앞에서 이유를 알려 준다 (적이 남았거나 상자를 안 열었을 때)
export function drawDoorHint(ctx, cam, world, player, cleared) {
  const door = world.doors.find((d) => overlaps(player, d));
  if (!door) return;
  const chestLeft = world.chests.some((c) => !c.opened);
  if (cleared && !chestLeft) return;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(!cleared ? '적을 모두 처치해야 열려요' : '상자를 열어야 지나갈 수 있어요', door.x - cam.x + door.w / 2, door.y - cam.y - 8);
  ctx.textAlign = 'left';
}
