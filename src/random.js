// 무작위 도우미. rng 를 넘기면(0 이상 1 미만을 돌려주는 함수) 같은 결과를 재현할 수 있다.
// 배열을 섞은 복사본을 돌려준다 (Fisher–Yates, 원본은 그대로)
export function shuffled(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 스테이지의 방 순서: 첫 방(first)이 정해져 있으면 그 방을 맨 앞에 두고 나머지만 섞는다 (game.json stageFirstRoom)
export function stageRoomOrder(list, first, rng = Math.random) {
  if (!first || !list.includes(first)) return shuffled(list, rng);
  return [first, ...shuffled(list.filter((r) => r !== first), rng)];
}

// 스테이지 한 판의 방 순서 (game.json stageLayout): 첫 방 → 난이도 곡선에 맞춘 전투 방들 → 엘리트. 설정이 없으면 위의 stageRoomOrder 와 같이 섞는다
export function stageRoomPlan(layout, rng = Math.random) {
  const D = layout.difficulty;
  const count = layout.combatRooms[0] + Math.floor(rng() * (layout.combatRooms[1] - layout.combatRooms[0] + 1));
  const plan = [layout.first];
  while (plan.length < count) {
    const cap = layout.curve[Math.min(plan.length, layout.curve.length - 1)];
    const pool = Object.keys(D).filter((r) => !plan.includes(r) && D[r] <= cap);
    if (!pool.length) break;
    plan.push(pool[Math.floor(rng() * pool.length)]);
  }
  return [...plan, layout.elite];
}
