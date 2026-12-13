// 공격 속도(준비·회수 시간 단축) 공통 규칙.
// 출처(갈증 증강·관성 연계·초과 소환 …)마다 '준비·회수 시간을 몇 % 줄이는가'를 0~1 로 내면, 더해서 상한(player.json attackSpeedCutCap)까지만 적용한다.
// 타격 구간(active)과 히트스톱은 줄이지 않는다 (철퇴의 무게감) — 적용은 playerWeapon.js updateAttack.
export function sumSpeedCuts(cuts, cap) {
  let total = 0;
  for (const c of cuts) total += Math.max(0, c);
  return Math.min(cap, total);
}

// 단축 비율 cut(예: 0.4 = 시간 40% 감소) → 시간이 흐르는 속도 배율 (1 / (1 - cut))
export function phaseRate(cut) {
  return 1 / (1 - cut);
}
