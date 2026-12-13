# 분동 갈래 개편 계획 (회전 차지 → 관성)

> **상태: 구현 완료 (0.9.0).** 아래는 구현 전 분석·계획 원문이다. 확정된 결정(관성 소비 = 초과 소환 통일, 방출 = 최대 관성에서 X 길게 0.2초, 방패에 막힌 타격은 안 쌓임, 갈증 증강도 준비·회수만 단축·상한 40%, 방어 파괴 = 방패 벗기기, X 자동 반복 폐지)은 `docs/IMPLEMENTED.md`·`CHANGELOG.md` 참고.

기준: 0.8.13 코드, Claude Docs '무기·증강 설계안' rev 142 (분동 갈래 = 관성 축적 → 관성 연계 → 초과 소환). 수치는 모두 초안.
설계안 구현 메모의 순서(1 의존성 분석 → 2 관성·HUD → 3 적중 축적 → 4 소비·강화 기본 공격 → 5 연계·순간이동 → 6 초과 소환 → 7 태그·밸런스 → 8 문서·회귀)를 따른다.

## 1. 설계 변경 요약

| | 지금 (0.8.13) | 설계안 |
|---|---|---|
| 1단계 | 회전 차지: X 꾹 = 차지·쳐내기, 방출 사슬 +30%, 자동 사거리 보정 | **관성 축적**: 직접 적중으로 관성 0~5. 일반 +1, 끝부분 +2, 공격 1회당 1번만. 관성 1당 직접 공격 피해 +5%(최대 +25%). 소비해 강화 공격 |
| 2단계 | 쳐내기 축적: 투사체 5개 저장·15° 반사 | **관성 연계**: 관성이 높을수록 준비·회수가 짧아짐(최대 -20%). 타격 판정 구간은 그대로. 순간이동 뒤에도 관성·콤보 단계 유지 |
| 3단계 | 채찍 폭풍: 회전 스택·전방 아치 | **초과 소환**: 최대 관성에서 유지(강화 직접 공격·빠른 연격) 또는 방출(관성 전부 소비, 지금 콤보 단계의 거대 철퇴 강화 공격) |
| 금지 | – | 자동 사거리 보정 없음, 적을 던지거나 모으는 효과 없음, 2차 피해(충격파·태그·지속)로는 관성이 안 쌓임, 방을 옮기면 0, 사거리·크기는 관성으로 자주 안 바뀜 |

결박·투척·이동 갈래는 건드리지 않는다.

## 2. 의존성 분석

### 2-1. 통째로 교체 (분동 전용)
| 위치 | 내용 |
|---|---|
| `src/spinCharge.js` (204줄, `PlayerSpin` mixin) | 차지 입력 가르기(`updateCharge`), 방출(`releaseCharge_`), 회전 적중(`spinHits`), 쳐내기(`tryDeflect`), 스택(`addSpinStack`), 차징 끊김(`interruptCharge`), 궤도 그리기(`drawChargeSpin`) |
| `playerWeapon.js` | `tuneSwingLength`(107~135)·`swingLengthScale`, 채찍 폭풍 아치 판정(`attackHitTest` 안 `swingStorm` 분기 148~175, `hit.max`), `startAttack` 의 방출 처리(228~235), `updateAttack` 의 차지 분기(257~268), `drawStormSpin`(417~), `draw` 의 차징·폭풍 분기(354~358) |
| `player.js` | 필드 60~90(`charging`·`chargeLevel`·`storeCharges`·`storedShots`·`spinStacks`·`spinHitCd`·`swingStorm`·`pendingRelease`·`releaseCharge`…), 108 `chargeCooldownTimer`, 164·300 `interruptCharge`, 187 `chargeMoveMultiplier`, import(14)·`applyMixins`(357) |
| `player.json` `chainWeapon` | `charge*`·`deflect*`·`store*`·`reflect*`·`storm*`·`tune*`·`chargeLengthMul`·`chargeHitDamage` 키 약 30개 (158~189). `tipBonusMultiplier`·`minTipExtension`·`tuneMinTipExtension`은 사용처 확인 후 정리 |
| `skills.json` | `cw_spin_charge`·`cw_deflect_store`·`cw_whip_storm` (열 `pos[0]=2`, 단계 `pos[1]=0..2`) → 새 3개로 교체. **`pos` 를 그대로 두면** `skills.js` `branchList/branchChoices` 는 열 기준이라 수정 불필요 |
| 표시 | `hud.js:14` 디버그 줄, `hudSlots.js` 55~61(차징 쿨타임·게이지·툴팁), `statusUI.js:30` `when: 'charge'`, `game.json` `statusStats` 21행·`hudSlots` 문구 |
| 테스트 | `tests/regress.cjs` 39~41행(`cw_spin_charge`·`cw_deflect_store`) 등 분동 장면 |
| 문서 | `IMPLEMENTED.md` §2·§4, `CLAUDE.md` '사슬 무기'·'증강 5종' 문단, `docs/TESTING.md` '분동 갈래', Claude Docs 사본 |

### 2-2. 함정: `spinCharge.js` 안에 분동과 무관한 로직이 섞여 있음
`chargeDamageMul`·`attackSpeedMul` getter 는 분동 이름이 아니지만 **파일째 지우면 같이 사라진다.**
- `chargeDamageMul`: 처형 태그 3단계(`execBuffTimer`·`execBuffSwing`), 반동(`recoilSwing`), 바람걸음 영웅(`dashBonusSwing`), 근력 단련(`damageBonus`)
- `attackSpeedMul`: 갈증 증강(`thirstTimer`·`thirstSpeed`)
→ 가장 먼저 `playerWeapon.js`(또는 새 파일)로 옮기고 이름을 `attackDamageMul`·`attackSpeedMul` 로 정리. 이때 **회귀 기록이 1프레임도 안 바뀌어야 한다**(순수 이동). 이 두 getter 는 `attackHitTest`·`updateAttack` 에서만 쓰이므로 스킬 피해(내리찍기·요요 등)에는 영향 없음.

### 2-3. 이름만 비슷한 것 (건드리지 않음)
- `flailStorm.js`·`pullChain.stormEnabled`·`cw_flail_storm`: **투척 갈래** 철퇴 폭풍. `chainWeapon.stormEnabled`(분동)와 이름이 겹침 → 분동 쪽을 지울 때 `pullChain.*` 를 같이 지우지 않게 주의.
- `tags.json` `stormEye*`(폭풍의 눈 증강), `chargerAI.js` `chargeCooldown`(돌격형 몬스터), `chain.js`/`playerDash.js` 의 `chain.charges`(사슬 대시 충전): 무관.
- `tipRangeX`(내리꽂기 밀어내기)·`tipFraction`·`tipHitMultiplier`·`weightModelScale`: 끝부분 판정 기본값, 유지.

### 2-4. 연결돼 있어 결정이 필요한 것
- **투사체 반사**: `projectiles.js:46` 이 `player.tryDeflect` 호출. 설계안: 코드는 지우지 않고 증강·특수 효과에 쓸지 검토. → 1단계에서는 `tryDeflect` 를 항상 `false` 를 돌려주는 얇은 껍데기로 남기고 `projectiles.spawn('player')`·`reflectHit` 태그 지점은 보존.
- **태그 연결 지점**(`tags.js`·`tagEffects.js` `MAIN_POINTS`, `combat.js:125`): `tipHit` 은 그대로(설계안 "기본 지점은 끝부분 직접 적중 그대로"). `releaseHit`(채찍 폭풍 최대 스택 방출)은 → **초과 소환 방출 공격의 직접 타격 1회에만** 사용하고, 충격파·추가 피해에서는 `emitTag` 를 부르지 않음(공명 과다 방지).
- **계산 방식**: 방출 충격파 등 2차 피해는 `takeShare` 류(나눠 받는 피해, 방패 무관)나 일반 `takeHit` 로 주되 **관성 가산·태그 발동 경로를 타지 않게** 한다. 지금 관성 가산 후보 지점인 `combat.js` 의 `attackHitTest` 루프가 직접 공격의 유일한 경로라 자연스럽게 만족 — 내리꽂기(`resolveSlam`)·`resolveBlasts`·`resolveExplosions`·태그 효과·요요·결박은 그 루프 밖.
- **순간이동**: 지금 이동 갈래는 '사슬 대시'(날아가기)이고 순간이동은 설계안에서 "대체 예정, 세부 미정". 따라서 "이동 중 관성·콤보 단계 유지"로 구현한다. 현재는 대시 중에도 `comboTimer` 가 줄어 `comboWindow` 가 지나면 콤보가 초기화되고(`updateAttack` 이 `dashTimer > 0` 이어도 위쪽에서 감소), 대시는 공격을 캔슬함 → **이동 중 `comboTimer` 정지**가 필요.
- **연계 시간 단축의 구조 문제**: 지금 `attackTimer -= dt * attackSpeedMul` 로 공격 전체를 균일하게 빠르게 함. 설계안은 "판정 구간은 그대로" → 시작(`startup`)·`chainDelay`·회수 구간만 줄이고 `active` 구간은 고정하는 **구간별 시간 배율**이 필요(`attackElapsed`·`canChain` 의 `startup+active+chainDelay` 계산, `attackDuration` getter 수정). 갈증 증강(공격 속도 +20%)도 설계안 "공격 속도가 올라도 무게감 유지" 와 같은 방식으로 맞출지 결정 필요.

## 3. 구현 계획 (PR 단위, 각 단계에서 `npm run build` + 바뀐 기능 확인)

**0단계 — 사전 기록**: `node tests/regress.cjs before.json` (분동 장면이 있는 현재 기준 기록 보관).

**1단계 — 의존성 분리 (구조 변경, 회귀 기록 완전 동일해야 함)**
- `chargeDamageMul`·`attackSpeedMul` 를 `playerWeapon.js` 로 이동·개명(내용 동일). `spinCharge.js` 에는 분동 전용만 남김.
- 분동 전용 필드를 `player.js` 에서 `spinCharge.js` 의 `initSpin()` 로 모아 놓기(다음 단계 삭제를 쉽게).
- 검증: 회귀 재생 전/후 `compare.cjs` 804프레임 동일.

**2단계 — 관성 자원 + HUD** (`src/inertia.js` 새 mixin `PlayerInertia`, 350줄 이하)
- 수치는 `player.json` `chainWeapon.inertia`: `max` 5, `gainNormal` 1, `gainTip` 2, `damagePerStack` 0.05, `linkMaxCut` 0.2 …(코드에 직접 쓰지 않음).
- 새 스킬 `cw_inertia`(1단계)가 `inertiaEnabled` 를 켬. 필드 `player.inertia`, `inertiaGainedAttackId`.
- HUD: 공격 슬롯 아래 관성 칸 5개(`hudSlots.js`), Tab 상태 창에 관성·피해 보너스 행(`game.json` `statusStats`), 개발용 `hud.js` 줄. 기존 차징 쿨타임 슬롯 표시 제거.

**3단계 — 적중 → 관성 축적**
- `combat.js` 직접 공격 루프에서 `e.takeHit` 성공 시 `player.gainInertia(hit.tip ? 2 : 1, player.attackId)` (공격 1회당 1번, 보스 포함, 방패에 막힌 타격은 보류).
- `chargeDamageMul` 대신 `attackDamageMul` 에 `1 + inertia × 0.05` 반영(직접 공격에만).
- 초기화: `run.js` `nextRoom`·`startStage`·`resetRun`·게임 오버 재시작에서 0. 피격 시에는 유지(설계안에 없음).

**4단계 — 기본 공격 강화·소비 입력** (미정 항목, 아래 질문 1·2 확정 후)
- 입력 방식 결정 → `touch.js` 에도 반영.
- 소비 규칙·강화 기본 공격 판정(`attackHitTest` 의 확장, 이펙트).

**5단계 — 관성 연계 + 이동 연동** (`cw_inertia_link`)
- 구간별 시간 배율(`startup`·`chainDelay`·회수만 `1 - 0.2 × inertia/max`).
- 이동(사슬 대시·내리꽂기) 중 `comboTimer`·`comboStep`·관성 유지.
- 새 회귀 장면: 같은 입력에서 판정 구간 프레임 수 불변, 총 시간만 감소.

**6단계 — 초과 소환** (`cw_overdrive`)
- 최대 관성에서 유지/방출. 방출 = 관성 0 + 현재 콤보 단계 강화(1타 거대 분동·넓은 범위·강한 경직 / 2타 위쪽 범위·빠른 연계 / 3타 집중 피해·지면 충격파·방어 파괴(방패 벗기기 `shield.js` 재사용, 그로기는 보스가 없어 보류)).
- 이 단계에서 `spinCharge.js`·`tuneSwingLength`·아치 판정·`player.json` 옛 키 삭제, `tryDeflect` 껍데기화.

**7단계 — 태그·밸런스**
- `releaseHit` 지점 재정의(위 2-4), 20% 1단계 확률과의 중복 체감 확인(속성 3개 동시), 관성 5 유지 vs 방출 가치 비교(처치 시간·피격 수 로그).

**8단계 — 문서·회귀**
- `IMPLEMENTED.md`(기준 버전 갱신)·`CLAUDE.md`·`TESTING.md` 분동 절 교체, Claude Docs 사본 동기화, `regress.cjs` 분동 장면 교체.
- 비교: 분동 장면 외(이동·콤보·대시·결박·투척) 라벨은 기록이 **전부 동일**해야 함. 분동 장면은 새 기록으로 기준 갱신.

버전: 단계별 PATCH, 갈래 교체가 완료되는 6단계에서 MINOR(0.9.0) 여부는 사용자 결정.

## 4. 확인이 필요한 항목 (설계안 '미정')
1. **관성 소비 입력**: 1단계의 "관성을 소비해 강화 공격"과 3단계의 방출은 같은 것인가? 제안: 1단계는 소비 없이 축적·피해 보너스만, 소비 강화는 3단계 방출로 통일.
2. **방출 입력**: 제안은 최대 관성에서 X 꾹(기존 `chargeHoldThreshold` 재활용) = 방출, 탭 = 유지. 터치 버튼 영향 있음.
3. **방패에 막힌 타격**이 관성을 쌓는지(제안: 안 쌓음), **피격** 시 관성 유지 여부(제안: 유지).
4. 갈증 증강의 공격 속도를 연계와 같은 구간별 방식으로 바꿀지.
5. 그로기(보스) 보류, 방어 파괴 = 방패 벗기기로 대체해도 되는지.
6. 설계안 "순간이동 이동기로 교체 예정"이 확정되면 5단계 이동 연동을 다시 점검.
