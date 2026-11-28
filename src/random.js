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
