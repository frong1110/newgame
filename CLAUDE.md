# CLAUDE.md
# Project Context: Phaser 3 Web Game Prototype
- Engine: Phaser 3 (JavaScript/ES Modules)
- Goal: Rapid prototyping, clean modular code, 60fps performance

# Directory & Token Optimization Rules
- NEVER read or scan `node_modules/`, `dist/`, `.git/`, or raw binary folders (`assets/images/`, `assets/audio/`).
- Only check `assets/manifest.json` or `PreloadScene.js` to verify asset keys.
- Keep individual files under 350 lines. Split logic into `scenes/`, `entities/`, `systems/`, and `ui/`.

# Phaser Coding Conventions
- Use Arcade Physics unless Matter.js is explicitly requested.
- Clean up event listeners, timers, and tweens inside scene `shutdown` or `destroy` events to prevent memory leaks.
- Keep game balance numbers (speed, HP, spawn rate) in a single `src/config/constants.js` file so tweaks don't require editing logic files.

# Workflow Rules
- Before implementing a new mechanic, briefly outline the file changes in 3-5 bullet points.
- Output only changed code blocks or targeted edits instead of rewriting entire files.

## 컨셉
캐릭터 1명, 방을 클리어할 때마다 스킬 후보 2~3개 중 하나를 골라 그 판의 빌드를 쌓는 로그라이트. 죽으면 스킬 초기화.
첫 주 무기는 사슬(휘두르기, 당기기, 갈고리 이동). 기획 문서: 'Claude와 함께하는 1인 게임 개발 로드맵', '무기·증강 설계안' (Claude Docs).

## 기술 스택
- 언어: JavaScript (ES 모듈, 프레임워크 없음)
- 렌더링: HTML5 Canvas 2D
- 빌드/개발 서버: Vite 8.3.x (`package.json` 의 `devDependencies`)
- 런타임: Node.js 22 (Vite 8 요구사항: `^20.19.0 || >=22.12.0`)
- 배포: GitHub Actions → GitHub Pages (`.github/workflows/deploy.yml`)

## 폴더 구조
```
.
├── index.html               # 진입 HTML (캔버스 + src/main.js 로드)
├── vite.config.js           # Pages 배포 시 base 를 '/<repo>/' 로 자동 설정
├── package.json             # version = 게임 버전 (화면·탭 제목에 표시)
├── CHANGELOG.md             # 버전별 변경 기록
├── docs/IMPLEMENTED.md      # 구현 현황 목록 (표 중심 요약. 기능을 바꿀 때마다 함께 갱신)
├── docs/TESTING.md          # 테스트 가이드 (평소엔 읽지 않음. 필요할 때만 — 아래 '테스트 규칙')
├── tests/                   # regress.cjs (결정적 회귀 재생), compare.cjs (기록 비교)
├── src/
│   ├── main.js              # 진입점: 객체 생성, 고정 시간 간격 루프, 한 프레임 진행, 카메라, 그리기 순서
│   ├── gameState.js         # 모듈들이 공유하는 상태 S(모드·방 진행·선택 창·메뉴 상태와 핵심 객체)와 applySkills
│   ├── run.js               # 런 진행: 스테이지 시작·처음부터·방 전환·이름 배너, 스테이지 시작 갈래 선택, 선택 창 입력, 상자 열기, 문
│   ├── screens.js           # 시작 메뉴·스킬 트리 화면의 입력 처리
│   ├── combat.js            # 한 프레임 타격 판정 (휘두르기·내리꽂기·던져진 적·몸통 충돌, 화면 멈춤)
│   ├── effects.js           # 이펙트(먼지·불꽃·번쩍임·충격파·사슬 옮겨 붙기)와 화면 흔들림
│   ├── bindChains.js        # 결박 갈래: 사슬 감옥 훅, 감기 상한·사슬 끊김, 묶인 사슬 그리기
│   ├── bindPull.js          # 결박 갈래: 팽팽한 줄(선 피해·속박), C 끌어모으기(충돌 / 사슬 감옥 폭발)
│   ├── airMoves.js          # 사슬 무기 공중 3타(앞으로 한 바퀴 내려찍는 강제 착지 마무리)·공중 1·2타 체공·순간이동 직후 전방 강타 (Player 에 붙는 mixin)
│   ├── inertia.js           # 분동 갈래: 관성 축적·강화 공격(X 길게)·연계·초과 소환 (Player 에 붙는 mixin)
│   ├── attackTiming.js      # 공격 속도 공통 규칙: 출처별 준비·회수 단축 합산·상한 (타격 구간·히트스톱은 그대로)
│   ├── flailStorm.js        # 투척 갈래 3단계 철퇴 폭풍 (C 길게: 여러 적 붙잡아 돌리고 앞/↑/↓ 로 날림)
│   ├── projectiles.js       # 투사체 (쳐내기 대상, P 키 테스트 발사)
│   ├── tags.js              # 태그 연결 지점 이벤트(emitTag / onTag)와 태그 단계 도우미(tagStage, 구속 상한·시간)
│   ├── tagEffects.js        # 태그 공명 효과: 번개·불·얼음·구속·처형 (연결 지점 확률 발동, 사망·화상 종료 훅)
│   ├── status.js            # 적 상태이상: 화상·둔화·빙결·감전 스턴·도주 (enemy.status)
│   ├── chest.js             # 상자('C' 타일): 적 전멸 후 ↑ 로 열면 증강 3택1 (그리기·잠긴 문 안내, 상태 world.chests)
│   ├── random.js            # 섞기 도우미 (shuffled)
│   ├── menuUI.js            # 시작 화면(게임 시작 버튼·스테이지 선택)과 스테이지 이름 배너 그리기 (목록은 game.json 의 stageMenu)
│   ├── hudSlots.js          # 하단 HUD 슬롯: 공격(X)·당기기(C)·대시(Shift) 아이콘·키·쿨타임 부채꼴·충전 배지·차징 게이지·툴팁 (목록은 game.json 의 hudSlots)
│   ├── statusUI.js          # 상태 창(Tab): 보유 증강과 현재 스탯 그리기 (스탯 목록은 game.json 의 statusStats)
│   ├── hud.js               # 화면 글자 (디버그 HUD, 보유 스킬, 버전)
│   ├── input.js             # 입력 (키보드 + 화면 버튼, down / pressed / released)
│   ├── controls.js          # 조작 키 코드 상수
│   ├── touch.js             # 모바일 화면 버튼 (방향 패드·행동 버튼 → 키 코드로 Input 에 전달)
│   ├── player.js            # 플레이어 본체: 생성·리스폰, 매 프레임 업데이트, 피격, 그리기 (아래 세 파일을 mixin.js 로 붙임)
│   ├── playerWeapon.js      # 주 무기: 사슬 휘두르기(콤보·끝부분·분동 보정) / 검, 특수 버튼 대상, 무기 그리기
│   ├── playerDash.js        # 대시: 8방향 조준, 대시 / 대시 사슬 시작, 잔상, 무적 판정
│   ├── playerSlam.js        # 대시 트리 내리꽂기
│   ├── mixin.js             # 여러 파일의 메서드를 한 클래스에 붙이는 도우미
│   ├── chargerAI.js         # 돌격형 몬스터 AI (순찰 → 접근 → 준비 → 돌진 → 지침). enemies.json 의 ai 항목
│   ├── meleeAI.js           # 근접형 몬스터 AI (접근 → 전조 → 휘두름 → 후딜). enemies.json 의 ai 항목
│   ├── exploderAI.js        # 자폭형 몬스터 AI (순찰 → 빠르게 접근 → 전조 깜빡임 → 폭발). enemies.json 의 ai 항목
│   ├── executionerAI.js     # 엘리트 사형집행인 AI (조준 → 사슬로 플레이어 끌어당김 → 내려치기). enemies.json 의 ai 항목
│   ├── shield.js            # 방패형 몬스터: 정면 방어·반격·방패 벗기기·그리기 (enemies.json 의 shield 항목)
│   ├── rangedAI.js          # 원거리형 몬스터 AI (거리 유지 → 준비(빨간 조준선) → 빠른 탄 발사). enemies.json 의 ai 항목
│   ├── enemy.js             # 적 (테스트용 더미: 순찰, 피격, 속박, 공중 상태(던져짐·띄워짐), 매달림, 밀려남, 사망)
│   ├── physics.js           # 타일 충돌(moveAndCollide), 사각형 겹침 판정
│   ├── chain.js             # 던지는 사슬 (대시 사슬: 걸리면 바로 날아가기 / 당기기: 끌어오기·회전 투척·띄우기·철퇴 폭풍 / 내리찍기)
│   ├── skills.js            # 스킬 트리 (보유 스킬 → 플레이어 수치 계산, 후보 뽑기)
│   ├── skillUI.js           # 스킬 선택 창 / 스킬 트리 창 그리기
│   ├── world.js             # 타일맵 데이터 해석·그리기
│   ├── audio.js             # 효과음 (임시: Web Audio 로 즉석 생성, 수치는 game.json 의 sfx)
│   └── data/                # ★ 모든 수치·레벨 데이터
│       ├── index.js         # 데이터 진입점 (PLAYER, GAME, LEVELS export)
│       ├── player.json      # 이동·점프, weapon(주 무기), chainWeapon(사슬 휘두르기 콤보·끝부분), attack(검), pullChain(당기기·투척 갈래: launch*/slam*/storm*), dash, chain(대시 사슬), slam(대시 트리 내리꽂기), hurt
│       ├── enemies.json     # 적 종류별 수치 (dummy 순찰 더미, charger 돌격형, 체력 150). respawnTime 0 = 다시 안 나타남
│       ├── difficulty.json  # 난이도(성흔 단계)별 배율 (돌진 준비시간 등). 주소 ?difficulty=N 으로 단계 선택
│       ├── augments.json    # 상자 증강 5종(근력 단련·바람걸음·흡혈·철벽·조임목)의 등급별(일반/희귀/영웅) 효과·확률 (skills.json 과 같은 stat 효과 형식)
│       ├── tags.json        # 태그 공명 수치 (단계별 확률·효과, 모두 초안)
│       ├── skills.json      # 스킬 트리 정의 (트리 → 스킬: requires, effects, 화면 위치 pos). pickOnRoomClear: 방 클리어 시 선택 창 사용 여부
│       ├── game.json        # 타일 크기, 물리 스텝, 카메라, 이펙트 시간, 효과음(sfx) 등
│       └── levels/*.txt     # 문자 타일맵 ('#' 땅, '.' 빈칸, 'P' 시작 위치, 'E' 더미, 'c' 돌격형, 'a' 원거리형, 'm' 근접형, 'g' 방패형, 'r' 자폭형, 'X' 엘리트 사형집행인, '=' 한 방향 발판, 'C' 상자, 'D' 다음 방 문 — 글자와 종류는 game.json 의 enemyChars)
├── .github/workflows/deploy.yml
└── graphify-out/            # (저장소에 없음, .gitignore) graphify 코드 그래프. 필요할 때 로컬에서 /graphify 로 만든다
```

## 명령어
```bash
npm install        # 최초 1회
npm run dev        # 로컬 개발 서버 (http://localhost:5173)
npm run build      # dist/ 로 프로덕션 빌드
npm run preview    # 빌드 결과 미리보기
```
`index.html` 을 파일로 직접 열면 ES 모듈 때문에 동작하지 않는다. 반드시 `npm run dev` 로 실행.

## 버전 규칙
- 게임 버전은 `package.json` 의 `version` 하나만 기준으로 한다. `vite.config.js` 가 `__APP_VERSION__` 으로 넣어 주고, 화면 위쪽 가운데와 탭 제목에 `v0.1.0` 처럼 표시된다.
- PR 을 만들 때마다 버전을 올리고 `CHANGELOG.md` 맨 위에 새 항목(버전, 날짜, 바뀐 점)을 추가한다.
  - **기본은 PATCH 만 올린다 (0.3.0 → 0.3.1).** 스킬 하나 추가·수정, 수치 조정, 버그 수정, 연출, 문서 등 사소한 변경은 모두 여기에 해당한다.
  - **기능을 추가·변경·삭제할 때는 `docs/IMPLEMENTED.md` 의 해당 항목도 같은 PR 에서 고치고, 그 문서 맨 위 '기준 버전'을 새 버전으로 올린다.**
  - MINOR (0.3.0 → 0.4.0) 는 새 무기·캐릭터·맵·큰 시스템처럼 큰 단위이거나 사용자가 따로 요청할 때만 올린다.
- 현재 버전: 0.9.1

## 테스트 규칙
- **작은 변경**(수치 조정, 스킬 하나 추가·수정, 버그 수정, 연출, 문서): 바뀐 기능만 확인하고 `npm run build`. **회귀 재생과 graphify 재생성은 하지 않는다.**
- **구조를 바꾸는 작업**(파일 분리·합치기, `physics.js`·`input.js`·`enemy.js`·`chain.js` 같은 공용 모듈, 프레임 진행 순서): 바꾸기 전과 후에 회귀 재생을 돌려 기록이 똑같은지 확인한다. graphify 는 그래도 요청이 있을 때만.
- 무엇을 어떻게 확인하는지(기능별 체크리스트·기대값, 회귀 재생 방법, 함정)는 **`docs/TESTING.md`** 에 있다. **필요할 때만 열어서** 바뀐 부분 항목만 읽는다. 전체를 매번 읽지 않는다.
- 새 기능을 넣으면 `docs/TESTING.md` 에 확인 항목을, 구조 변경에 영향이 있는 기능이면 `tests/regress.cjs` 에 장면을 추가한다.

## 코드 규칙
- **스킬 피해 수치는 사슬 데미지(`chainWeapon.combo[0].damage`, 1타 몸통 피해, 지금 10)의 배수로 `player.json`·`tags.json` 에 적고, 쓸 때 `player.chainDamage` 를 곱한다** (내리찍기 `slamDamage` 3 → 30 처럼). 사슬 데미지를 바꾸면 스킬 피해가 함께 비례해서 변한다. 끝부분 피해(콤보 `damage`·`tipDamage`)·화상·처형 같은 비율 효과는 해당 없음.
- **수치를 코드에 직접 쓰지 않는다.** 속도, 점프력, 중력, 쿨다운, 데미지, 지속 시간 등 밸런스·조작감에 영향을 주는 값은 `src/data/` 의 데이터 파일(JSON 등)에 두고 `src/data/index.js` 를 통해 가져온다.
  - 예외: 0/1 같은 로직 상수, 그리기용 픽셀 오프셋.
- 새 스킬·적·방도 데이터 파일로 정의하고, 코드는 그 데이터를 해석하는 쪽으로 작성한다.
- 레벨은 `src/data/levels/` 에 텍스트 타일맵으로 추가한다. 기본 맵은 `bind.txt`(결박 시험장 + 맨 왼쪽 구역 D 돌격형·원거리형 시험장, 플레이어 시작은 구역 A), 주소에 `?level=level1` 이면 옛 시험장(회귀 재생 기준).
- 스킬은 `src/data/skills.json` 에 추가한다. 효과는 `{ "stat": "dash.speed", "op": "mul"|"add"|"set", "value": … }` 로 `player.json` 의 수치를 바꾸는 방식이다. 플레이어 코드는 `PLAYER` 대신 `this.stats`(스킬 적용된 수치)를 읽어야 한다. 새 동작이 필요한 스킬은 `player.json` 에 기본값을 가진 수치를 추가하고 코드에서 그 값을 보고 동작하게 한다 (예: `dash.directions` 2→8, `dash.mode` 'dash'→'chain', `chain.slamAfterZip` false→true).
- 조작: ←/→ 이동, Space 점프(2단, **한 방향 발판 위에서 ↓ + Space = 발판 통과해 내려가기**: `player.dropThrough`·`physics.js` `dropTop`, 속도 `dropThroughSpeed`. 모바일은 방향 패드 아래 + 점프 버튼), X 공격(눌 때마다 1회·3타 콤보 연계, 꾹 눌러도 자동 반복 없음. 관성이 최대면 X 길게 = 강화 공격), C 특수(사슬: 당기기, ↑↓ 로 조준. 요요 투척이 있으면 ↑ 는 조준 대신 '띄우기', 앞(←/→) + C 는 요요 투척. 철퇴 폭풍이 있으면 탭 = 당기기, 꾹 = 회전 후 방향 입력으로 발사), P 테스트용 투사체, Shift 대시, K 스킬 트리(테스트용: 클릭 또는 ↑↓+Enter 로 배우기/해제, Q 로 주 무기 사슬↔검, T 로 무기·이동 트리 ↔ 공용 증강(태그) 페이지), R 처음부터(스킬 초기화 — 플레이어 사망이 생기기 전까지 임시), **Tab 증강·스탯 창**(플레이 중 Tab 으로 열고 Tab/Esc 로 닫음, 열려 있는 동안 게임 정지. 모바일은 위쪽 '정보' 버튼).
- 스킬 트리 규칙(설계안): 무기마다 세 갈래 × 3단계, 앞 단계를 가져야 다음 단계. 설계만 있고 동작이 없는 스킬은 `skills.json` 에 `"implemented": false` 로 넣는다 (트리에 '준비 중'으로 보이고 배울 수 없음).
- 모바일: 터치 기기에서는 화면 버튼이 자동으로 나온다 (PC 에서는 주소에 `?touch=1`). 버튼은 키보드와 같은 키 코드를 `Input.pressVirtual/releaseVirtual` 로 넣으므로(누름 상태의 기준은 `Input.isVirtualDown`, 창이 열리거나 포커스를 잃으면 모두 해제, pointerup 을 놓쳐도 창 전체 pointerup/cancel 로 해제) 새 조작을 추가하면 `touch.js` 에 버튼도 추가한다. 가로 화면 전용(세로면 안내 문구).
- 개발 서버에서는 `window.__game` 으로 player/enemies/world 상태를 볼 수 있다 (배포 빌드에는 없음). `__game.pause()` 로 실시간 루프를 멈추고 `__game.tick(n)` 으로 고정 간격 n 프레임을 진행하면 같은 입력에 항상 같은 결과가 나온다 (리팩터링 전후 비교 같은 회귀 테스트용).

## 현재 상태
프로토타입 1(손맛) 준비 단계.
- 구현됨: 타일 땅, 좌우 이동(가감속), 점프·2단 점프, 가변 점프 높이, 코요테 타임, 점프 버퍼, 착지/점프 스쿼시, 카메라 추적, 낙사 리스폰.
- 구현됨(전투 기초): X 3단 콤보(내려베기 → 올려베기 → 마무리 베기, 타마다 전진, 입력 버퍼·콤보 유지 시간, 단계별 수치는 `player.json` 의 `attack.combo` 배열), 히트스톱, 넉백, 눌 때마다 1회 공격(0.9.0 부터 꾹 눌러도 자동 반복 없음), 대시(Shift: 재사용 대기 `dash.cooldown` 3초, 땅·공중 1회, 대시 중 무적으로 적 통과, 공격 캔슬, 잔상), 테스트용 적(순찰, 체력 150, 피격 경직·넉백), 적 몸통 충돌 시 플레이어 넉백·무적 시간.
- 구현됨(로그라이트 루프 시제품): 적 전멸 = 방 클리어 → 다음 방(같은 맵, 적 다시 배치). 방 클리어 시 스킬 후보 3개 중 1개 선택 창은 구현돼 있지만 지금은 꺼 둠(`skills.json` 의 `pickOnRoomClear: false`). 대신 스킬 트리 화면(K)에서 직접 배우기/해제(잠긴 스킬은 선행 스킬까지 함께 배우고, 해제하면 그 스킬이 필요한 스킬도 함께 해제). 대시(이동) 트리(설계안 이동 갈래 3단계): **사슬 대시**(대시를 사슬 이동으로 대체, 대각선 이동 포함, 충전 2회 `chain.charges`·충전 시간 -30% `chain.rechargeTime` 3초 → 2.1초 — 충전은 하나씩 찬다) → **반동**(설계안 이동 갈래 2단계: 사슬 이동 직후 첫 공격 피해 +50%(`recoilBonus`, `recoilWindow` 2초 안), 적에게 걸어 날아가면 그 적 0.6초 경직·공격 취소(`recoilStun`), 도착 직후 0.2초 무적(`recoilInvincible`)) → **천장 사냥꾼**(사슬 이동 중 무적, 이동 뒤 `hunterWindow` 2초 안에 공중에서 착지하면 `hunterRadius` 110px 범위에 `hunterDamage`(3) 충격파). 이전 설계의 '대각선 대시'·'내리꽂기'는 숨김 페이지(skills.json `dashLegacy`, page 2)에 남겨 회귀 재생 호환. 사슬 대시(대시를 대체. 사슬을 던져 지형·적에 걸리면 잠깐 멈칫한 뒤 바로 그곳으로 날아감, 적이면 붙으며 피해. 적에게 날아갈 때는 '내 발이 적의 발보다 `chain.feetClearance` 위'를 노려서 같은 높이 적에게 수평으로 날아가고, 날아가다 턱·절벽 모서리에 걸리면 `chain.ledgeAssist` px 까지 올려서 넘어감(낭떠러지 건너편 적에게 가다 끊겨 떨어지던 문제 수정). 다시 누르는 방식(`chain.twoPress`)도 코드에 남아 있지만 꺼 둠) → 내리꽂기(사슬 이동이 끝난 뒤 `slam.readyTime` 안에 공격 키를 누르면(이동 중 미리 눌러도 됨) 분동을 뒤→머리 위→앞으로 크게 휘둘러 휘두르기 끝부분 거리의 땅에 수직으로 내리꽂음(그동안 공중에 멈춤·무적, 공중이면 `slam.maxDrop` 까지 떨어짐). 몸쪽(플레이어 중심 + `slam.areaNear`)부터 분동이 떨어진 지점 + `slam.areaFar` 까지의 적에게 큰 피해 + 충격파·화면 흔들림. 사슬 무기면 맞은 적을 휘두르기 1타의 끝부분 거리(`player.tipRangeX`)로 미끄러지듯 밀어내고 경직시켜, 바로 X 로 끝부분 적중을 이어 칠 수 있음(`slam.pushToTip`). 가능할 때 머리 위에 ▼ 표시). R 로 초기화.
- 구현됨(사슬 무기): 주 무기 기본값 사슬. X 휘두르기 3단 콤보(채찍 → 되감아 치기 → 내려치기). 사슬이 감겼다가 뻗으며 휘고, 판정은 휘두르는 궤적을 훑어서 계산. 지금 뻗은 사슬 끝에서 `tipFraction` 만큼이 끝부분(분동)이고, 사슬이 `minTipExtension` 이상 뻗었을 때만 끝부분 피해(몸통 10, 끝부분 20~30, 피해 단위 ×10) + 불꽃 이펙트. C 당기기(설계안 반영): 사슬을 던져 맞은 적을 플레이어 앞 1.5타일(`pullStopGap` 48px)까지 끌어와 0.6초 경직(`pullStun`, 진행 중이던 공격·전조 취소), 피해 0, 지형에는 걸리지 않음. **같은 적은 도착 후 2초(`repullLock`) 동안 다시 못 당기고, 보스 본체(`enemy.boss`)는 당기기 면역**(사슬이 되감김), 재사용대기 `pullChain.cooldown` 1.5초. 돌격 중에 당기면 돌격이 끊김(제어 효과). 사슬 무기 트리(결박·투척·분동 × 3단계) 전부 구현 — 결박 갈래: 감기(끝부분 적중 시 1초 속박(`tipBindTime`): 넉백 없이 제자리, X 자 사슬과 남은 시간 막대. 사슬은 속박이 풀려도 3초(`tipChainTime`, `enemy.chainTimer`) 유지되고 그동안 팽팽한 줄·끌어모으기·전이 대상이며, 캐릭터와 이어져 `bindTetherRange` 보다 멀어지면 끊어짐, **속박(제자리 고정)은 이미 묶여 있으면 재적중해도 시간이 리셋되지 않고, 끝난 직후 `bindCooldown`(적 데이터, 1.5초) 동안은 다시 걸리지 않음** — 사슬 연결은 그동안에도 맞을 때마다 3초로 리셋(`enemy.bind`: 연결만 갱신), 동시에 `bindMaxTargets`(3) 명까지, 넘으면 가장 오래된 적이 풀림: `bindChains.js` `bindWithCap`), 팽팽한 줄(묶인 적들 사이 사슬 선에 닿은 다른 적은 피해·속박, 묶인 적이 2명 이상일 때 C 가 당기기 대신 서로를 향해 날아가 충돌·피해·기절: `bindPull.js`), 사슬 감옥(묶인 적이 죽으면 `prisonRange` 안의 가까운 적 `prisonMaxTargets` 마리에게 사슬이 옮겨 붙어 속박: `Enemy.hooks.onBoundDied`, `enemy.bindAnchor`. C 는 충돌 대신 한 점으로 끌어모아 조인 뒤 묶은 수에 비례한 폭발), 투척 갈래 완성 — **요요 투척**(설계안: 앞(←/→) + C 로 끌어온 적을 사슬이 붙은 채 앞으로 던지고(`yoyoSpeed` 900, 최대 `yoyoRange` 260px) 되감아 플레이어 앞으로 돌아오게 함(`yoyoReturnSpeed`). **궤적은 타원: 나갈 때 위로 휘는 호, 돌아올 때 아래로 휘는 호. 휘는 정도 `yoyoArcHeight`(20px, 적 몸 높이의 절반 이하로 제한)라 직선 방향의 같은 높이 적은 그대로 맞음. 돌아오는 길에 부딪힌 **일반 적 1마리**(`yoyoDragMax`)가 휘감겨 함께 끌려오고(보스 본체·`grabbable=false`·적 데이터 `yoyoDraggable: false`(엘리트·방패형 예정) 제외), 도착하면 던진 적·끌려온 적에게 마무리 타격(`yoyoFinishDamage`)과 살짝 띄우기(`yoyoFinishHeight` 70, 이후 ↑+C 내리찍기 콤보 가능).** 가는 길·돌아오는 길에서 부딪힌 적이 각각 피해(왕복 2회), 던진 적은 벽에 부딪히면 `yoyoWallDamage`, 다른 적에 부딪히면 `yoyoBumpDamage` 추가 피해(구간당 상대마다 1회): `yoyo.js`. **적중 임팩트**: 던져진 적이 다른 적에 부딪힐 때마다 번쩍임·충격파(`yoyoImpactRadius`)·화면 흔들림(`yoyoImpactShake`)·효과음, 벽에 부딪히면 `yoyoWallImpactMul`(1.6)배로 더 크게: `combat.js` `yoyoImpact`. 앞 입력 없이 C 만 누르면 그냥 당기기, C 를 누를 때나 당기는 동안 ↑ 면 대신 위로 띄움: `pullChain.launchHeight`/`launchHangTime`/`launchGravity`), 내리찍기(공중 상태 적이 `slamRange` 안에 있으면 C 가 대기시간을 무시하고 그 적을 따라가 감아 바닥에 꽂음 → 꽂힌 적 + 주변 적 피해, 충격파·흔들림), 철퇴 폭풍(C 탭 = 당기기, C 길게(`stormHoldThreshold`) = 사슬을 돌려 닿는 적(`stormGrabReach*` 타원, 최대 `stormMaxHeld`)을 모두 붙잡아 같이 돌리다가 놓으면 입력 방향으로 한꺼번에 날림 — 앞: 전방 비행, 부딪힌 적 피해, 벽·맵 끝에서 폭발·기절 / ↑: 띄움 → 내리찍기 콤보 / ↓: 바로 내리찍어 바닥 폭발. 회전 중 공격·대시 키는 취소, 보스 본체는 `grabbable=false` 로 면역, 쿨타임 `stormCooldown` 은 슬롯만: `flailStorm.js`, 폭발 처리 `combat.js` `resolveBlasts`). 던져지거나 띄워진 적은 '공중 상태'(`enemy.flight`, 하늘색 테두리 + ▲)이고, 땅에 닿으면 풀림. 분동 갈래 — **관성**(0.9.0, 이전 회전 차지·쳐내기 축적·채찍 폭풍을 교체, `inertia.js`·`attackTiming.js`): **관성 축적**(`cw_inertia`)은 직접 적중으로 `player.inertia` 0~`inertiaMax`(5)가 쌓임(일반 +`inertiaGainNormal` 1, 끝부분 +`inertiaGainTip` 2, **공격 1회당 한 번**, `combat.js` 의 `attackHitTest` 루프에서만 `gainInertia` — 방패에 막힌 타격·무적 적·강화 공격 자신·2차 피해(충격파·태그·지속·요요·내리꽂기)는 안 쌓임). 관성 1당 직접 공격 피해 +`inertiaDamage`(5%, `attackDamageMul` 에만 곱해지고 스킬 피해에는 영향 없음). **최대 관성에서 X 를 새로 길게(`burstHoldTime` 0.2초) 누르면 관성 전량 소비 + 그 콤보 타 강화**(`startAttack(step, true)`, `player.swingBurst`/`player.burst`, `chainWeapon.burst`: 피해 ×2·길이 ×1.1·끝부분 판정 ×1.2·밀림 ×1.5·히트스톱 ×1.3·경직 0.25초). X 탭은 일반 공격이고 관성 유지, **눌러 둔 채 최대에 도달해도 자동 방출 없음**(눌렀을 때 최대였던 입력만 홀드를 잼). **일반 공격은 누른 즉시 시작**하고(지연 없음) 홀드 판정(0.2초)이 끝나면 그 타를 강화로 바꿔 씀 — 준비 구간(0.07~0.12초)이 홀드 시간보다 짧아 타격 전에는 구분할 수 없어, 홀드 중 일반 타가 먼저 나갈 수 있음(홀드 시간은 히트스톱 동안 멈춤). 관성은 피격·낙사 리스폰·이동·사슬 이동에서 유지, 방을 옮기거나 처음부터 하면 0(`resetInertia`). **관성 연계**(`cw_inertia_link`): 관성 비율만큼 공격 준비·회수 시간 단축(`linkMaxCut` 20%), 타격 구간·히트스톱은 그대로, 사슬 이동·대시가 공격을 끊어도 `comboWindow` 를 새로 줘 콤보 단계 유지(`cancelAttackForMove`). **초과 소환**(`cw_overdrive`): 강화 공격이 타마다 달라짐(`chainWeapon.overdrive[타]`) — 1타 거대 분동(길이 ×1.15·끝부분 ×1.3)·강한 경직 0.6초, 2타 위쪽 범위 ×1.6·연계 단축, 3타 피해 ×1.5·앞쪽 지면 충격파(`resolveBurstShock`, 나눠 받는 피해)·방패 벗기기(`breakShield`, 적을 당기지 않음). 최대 관성 유지 중에는 공격 속도 +`overdriveHoldCut`. 방출 끝부분 적중은 태그 지점 `releaseHit`, 일반은 `tipHit`. 보스 그로기는 보류(방어 파괴 = 방패 벗기기로 대체). 자동 사거리 보정·회전 차지·쳐내기 저장은 없어졌고 `tryDeflect` 는 항상 false(반사 투사체 코드는 보존). **공격 속도 공통 규칙**(`attackTiming.js`·`playerWeapon.js` `speedCutSources`): 갈증 증강·관성 연계·초과 소환 2타 등 출처별 '준비·회수 단축 비율'을 더해 상한 `attackSpeedCutCap`(40%)까지만 적용. **X 입력(전 무기 공통)**: 누를 때마다 공격 1회(꾹 눌러도 자동 반복 없음, OS 키 반복은 `Input` 이 무시, 터치도 같음), 공격 중 다음 입력은 `inputBuffer`(0.18초) 동안 1회만 예약, 콤보 유지 `comboWindow`(0.5초, 마지막 공격 종료 후)는 버퍼와 독립. 끝부분 판정·분동 그림은 기본 1.3(`tipHitMultiplier`·`weightModelScale`), 끝부분 인정 최소 뻗음 `minTipExtension` 0.61. 끝부분 피해 = (몸통 + (끝부분 − 몸통) × `tipBonusMultiplier`) × `attackDamageMul`, 소수 그대로. 끝부분 적중 시 번쩍임 + 효과음(`audio.js` `playSfx('tipHit')`). 투사체는 적이 아직 쏘지 않아 P 키로 테스트 발사(`projectiles.js`). 검은 테스트용으로 남겨 둠.
- 구현됨(공용 증강 태그 공명, 설계안 반영): 태그 5종(번개·불·얼음·구속·처형), 개수 1/3/5 가 단계 1/2/3 (`player.stats.tags.<태그>`, 수치 `tags.json`). 사슬 연결 지점에서 확률 발동 — 기본 지점: 휘두르기 끝부분 적중·관성 강화 공격 끝부분 적중(`releaseHit`)·반사 투사체 적중(반사 코드만 보존), 부가 지점(확률 절반): 당기기 도착·묶인 적 사이 사슬 선에 닿음, 묶인 적이면 다른 묶인 적에게도 번짐. 번개(연쇄·스턴·스턴 중 +30%·폭발), 불(화상 %최대체력/초·3중첩·종료 폭발), 얼음(둔화·3중첩 빙결·빙결 +20%·파편), 구속(속박 상한 +1/+2/+3 — **결박 갈래(감기)가 없어도 사슬 무기는 끝부분 적중 시 상한만큼 묶임**(`tagBindTime` 1초·사슬 3초), **사슬이 아닌 무기(검)는 적중 시 20% 로 0.5초 속박**(기본 상한 2명, 사슬 없이 제자리, `swordChance`·`swordBindTime`·`swordBaseCap`) — 3개부터 속박 +0.5초·묶인 적 +15%, 5개 전이), 처형(체력 10→15% 이하 즉사, 주변 도주, 다음 공격 +30%). 보스는 스턴·빙결 면역·%피해 절반, 스턴·빙결이 풀린 직후 1초는 새 제어 불가. 공용 증강 본체가 아직 없어 테스트용으로 스킬 트리 화면(K → T 로 페이지 전환)의 '공용 증강(태그)' 트리(태그별 1/3/5개 노드)로 태그 개수를 올린다. 적 체력 150(10 → 100 → 150), 무기 기본 피해(`chainWeapon.combo`·`attack.combo`) ×10.
- 구현됨(돌격형 몬스터, 맵·몬스터 설계안의 '돌격형 = 족쇄 죄수'): `chargerAI.js`. 순찰하다 플레이어가 같은 높이 `aggroRange`(420) 안이면 바라보며 접근 → `chargeRange`(280) 안이면 준비 동작(`windupTime` 0.5초: 멈추고 머리 위 느낌표) → 돌진(`chargeSpeed` 520, 최대 `chargeMaxTime`, 벽·낭떠러지에서 멈추고 **플레이어를 맞히면(무적·대시 회피 제외) 바로 끝나** 지침으로 넘어감, 준비·돌진 중 머리 위 느낌표) → 지침(`recoverTime` 0.5초) → 근접 공격 구간(`meleeTime` 5초를 개체마다 ±`meleeTimeVariance`(20%) 무작위로 스폰 때 정함: 쫓아가 `meleeRange` 안에서 준비 0.35초 → 휘두름 0.12초(앞쪽 `meleeReach` 타격 영역, `attackBox`) → 후딜 0.53초 반복, 약 1초에 한 번) → 돌격 재사용대기(`chargeCooldown`, 지금 0초 = 바로) → 다시 돌진. 난이도(`data/difficulty.json`, 주소 `?difficulty=N`, 성흔 단계)가 오르면 돌진 준비시간이 `chargeWindupMul` 배로 줄어듦(최소 `chargeWindupMin`). 준비·근접 중에는 맞아서 경직되면 끊기지만, **돌진 중에는 평타·피해 스킬로 끊기지 않음**(피해만 받고 경직·밀림 없음, `ai.armored`) — 속박·스턴(감전·팽팽한 줄 충돌 등)·빙결·끌려옴·붙잡힘·던져짐·띄움·밀림·도주 같은 제어 효과만 끊는다. 접촉 피해는 기존 적과 같음. 별의 힘 변이(돌진 끝 결정 파편)는 `burstRadius` > 0 으로 켬(기본 꺼짐). 맵 `bind.txt` 맨 왼쪽에 구역 D(돌격형 4마리 + 발판 2개)를 두어 적 종류별 시험.
- 구현됨(원거리형 몬스터, 맵·몬스터 설계안의 '원거리형 = 석궁병', `archer`·`rangedAI.js`): 순찰하다 플레이어가 `aggroRange`(560) 안이면 바라보며 거리를 유지(조준·발사는 항상 수평 — 세로로 `fireHeight`(50) 넘게 어긋나면 쏘지 않음, `keepMin` 200 보다 가까우면 물러나고 — 뒤가 막히면 그 자리에서 쏨 — `keepMax` 340 보다 멀면 다가옴) → 사거리(`fireRange` 500) 안·시야 확보·대기시간(`cooldown` 0.8)이 끝나면 **준비(`windupTime` 0.9초): 공격 궤도를 빨간 선으로 표시**(처음엔 플레이어를 따라 움직이는 옅은 선, 마지막 `aimLockTime`(0.3초)부터는 고정된 진한 선 = 피할 틈) → **탄속이 빠른 탄**(`projectileSpeed` 900, `projectileRange` 640) 발사 → 지침(`recoverTime` 0.7). 탄은 플레이어를 맞히면 피격, 지형에 막힘(분동 쳐내기는 0.9.0 에서 없어짐)(`projectiles.js`). 준비 중 맞거나 속박·빙결 등 제어를 받으면 조준이 끊김. 난이도(`?difficulty=N`)가 오르면 준비시간이 `rangedWindupMul` 배로 줄어듦(최소 `rangedWindupMin`). 맵 구역 D 에 3마리(발판 위 2, 바닥 1).
- 구현됨(근접형 몬스터 '몽둥이 간수' `clubGuard`·`meleeAI.js`, 글자 `m`): 순찰하다 같은 높이 `aggroRange`(420) 안이면 바라보며 느리게 접근(`approachSpeed` 70) → `meleeRange`(42) 안이면 전조(`windupTime` 0.35, 머리 위 점멸) → 휘두름(`activeTime` 0.12, 앞쪽 `meleeReach` 46) → 후딜(`recoverTime` 0.6) → 다시 접근. 돌격 없음. 전조·휘두름 중 맞으면 끊김.
- 구현됨(방패형 몬스터 '철갑 간수' `shieldGuard`·`shield.js`, 글자 `g`, 설계안 '방패형 = 정면 방어'): 근접형 AI(`meleeAI`)에 방패를 붙인 형태(체력 300, 이동 느림, **다른 몬스터보다 크게 그림 44×46**). **방패는 바라보는 쪽**에 있고 앞에서 들어오는 직접 타격(`takeHit`)은 막혀 피해 `blockDamageMul`(10%)·경직·밀림 없음, 결박·태그 효과도 안 걸림(`enemy.blocked`). 방패에 막힐 때 플레이어가 `counterRange`(90) 안이면 결정 방패가 **반격해 플레이어가 피해**(`counterCooldown` 1초). **정면으로 막으면 `lockTime`(1.5초) 동안 방향을 고정하고 멈춰 서서 공격하지 않음**(뒤를 칠 틈, `enemy.facingLock`), **뒤에서 치면 방패를 무시하고 피해 +20%**(`backDamageMul`), 번개 연쇄·화상 같은 나눠 받는 피해(`takeShare`)도 방패와 무관. 공격 중(휘두름·후딜)에는 방패가 내려가 빈틈. **무거운 적**(`heavy`): C 당기기가 끌어오지 못하고 대신 **방패를 벗겨** `breakTime`(4초) 동안 막지 못하고 0.6초 경직(플레이어가 끌려가는 연출은 아직 없음). **요요 투척 때 돌아오는 길에 휘감겨 끌려오지 않고**(`yoyoDraggable: false`), **철퇴 폭풍에 붙잡히지 않고 결박 끌어모으기(충돌·감옥 폭발) 대상에서도 빠짐**(`stats.heavy` — 묶여 있어도 제자리). 방패는 하늘색 막대, 벗겨지면 흐리게 + 남은 시간 막대. 방 조각 `labor`(1마리)·`guards`(2마리)·`twofloor`(1마리)에 배치 (STAGE1_HANDOFF 문서 기준, 이전에 임의로 `pit` 등에 넣은 것은 롤백)
- 구현됨(자폭형 몬스터 '결정 쥐' `crystalRat`·`exploderAI.js`, 글자 `r`, 설계안 '자폭형 = 위치를 강요, 터지며 넓은 범위 피해'): 작은 몸(21×21 = 돌격형 30×30 의 70%, 체력 40). 순찰하다 같은 높이 `aggroRange`(460) 안이면 **다른 적보다 빠르게**(`chaseSpeed` 240, 근접형 접근 70·순찰 40~90) 달려들다 `triggerRange`(52) 안이면 멈춰서 **0.5초(`fuseTime`) 동안 빠르게(`blinkInterval` 0.05초) 흰색↔빨강으로 깜빡이고** 터질 범위(`explodeRadius` 110) 원이 보임 → 터지면 **플레이어에게 피해 2**(`playerDamage`, `player.hurt(dir, damage)`)와 **반경 안 다른 몬스터(아군 포함)에게 피해 40**(`enemyDamage`, 나눠 받는 피해라 방패와 무관)을 줌(`combat.js` `resolveExplosions`). 전조 중에는 경직·밀림이 없고 제어 효과로도 끊기지 않음(`armored`, 사슬로 당겨도 그 자리에서 터짐) — 터지기 전에 죽이면 막을 수 있음. 자폭은 플레이어 처치가 아니라 흡혈 같은 처치 효과가 없음(`enemy.selfDestruct`). 방 조각 `labor`(3마리)·`guards`(1마리)·`vein`(8마리)에 문서 기준으로 배치
- 구현됨(버려진 감옥 1스테이지 방 조각 8개, 설계 문서 '버려진 감옥 1스테이지' `stage1.json`·STAGE1_HANDOFF): 전투 방 7개 + 엘리트 방 1개. `levels/cells.txt` 독방 복도(근접형 4, 난이도 1, 문서는 3마리지만 4마리로 유지), `pit.txt` 철창 통로(돌격 2·근접 1·원거리 2, 구덩이, 발판, 2), `labor.txt` 노역장(돌격 3·근접 2·자폭 3·방패 1 + 오른쪽 원거리 1, 2), `gallery.txt` 사격 회랑(원거리 4·돌격 1·근접 1, 발판 4단, 3), **`guards.txt` 경비 초소(돌격 1·방패 2·자폭 1, 3)**, **`vein.txt` 결정 광맥(자폭 8·돌격 1·근접 1·원거리 1, 발판, 2)**, **`twofloor.txt` 2층 감시대(돌격 2·원거리 2·근접 1·방패 1, 발판 2단, 3)**, **`exec.txt` 사형 집행실(엘리트 사형집행인 + 돌격 2·근접 1·원거리 2, 발판, 난이도 4)**. 문서의 `H`(갈고리 지점)는 벽, `v`(구덩이)는 빈칸으로 옮김. **한 판의 방 순서**(`game.json` `stageLayout.stage1`, `random.js` `stageRoomPlan`): 첫 방 독방 복도 고정 → 전투 방 합계 4~5개(첫 방 포함)를 난이도 곡선(1번째 ≤1, 2~3번째 ≤2, 4번째부터 ≤3)에 맞춰 중복 없이 무작위로 뽑음 → 마지막은 엘리트 사형 집행실(끝나면 같은 목록으로 처음부터. R 로 처음부터 다시 하면 새로 뽑음). 메뉴에서 시작하는 경우만 이렇게 뽑고, `?level=stage1` 직접 시작은 `game.json` `stages.stage1` 순서 그대로(8개 전부, 테스트용 고정), `?level=vein` 처럼 한 방만도 가능. 각 방의 `C` 는 상자. 보스 방(`간수장의 방`)·상점·이벤트·저주 제단·갈림길 문 선택은 아직 없음. 미구현 글자(`B` 간수장·`K` 감방 문 등)는 방 조각에 넣지 않음
- 구현됨(엘리트 '쇠사슬 사형집행인' `executioner`·`executionerAI.js`, 글자 `X`, 사형 집행실, 설계안 '맵·몬스터 설계안'·STAGE1_HANDOFF): 큰 몸(40×52, 체력 500, `yoyoDraggable: false`). 순찰하다 같은 높이 `aggroRange`(560) 안이면 바라보며 접근 → `strikeRange`(70) 안이면 **내려치기**(전조 `strikeWindup` 0.5초 → 휘두름 0.14초 → **후딜 `strikeRecover` 1.2초(큼)**), `hookRange`(380) 안·**재사용 대기(`hookCooldownMin`~`Max` 5~6초 무작위)** 가 끝나면 **조준**(`aimTime` **0.7초**: 앞쪽에 빨간 사슬 선, 마지막 `aimLockTime` 0.3초는 진하게) → **직선 갈고리 발사**(`hookSpeed` 900, 머리가 날아감): 플레이어에 닿으면(무적·대시 회피 중이면 그냥 지나감) 걸려서 `dragSpeed`(650)로 끌려옴(조작 불가, `dragStop` 58px 까지, 최대 `dragMaxTime` 0.7초) → 곧바로 내려치기 연계. **갈고리를 피하면(빗나가거나 벽에 막힘) 사슬을 회수하는 동안(`retractSpeed` 700) 무방비로 서 있음 = 반격 기회**. 조준·전조·갈고리·끌어오기 중 제어를 받으면 끊김(휘두름·후딜·회수 중엔 안 끊김). **엘리트라 CC 절반**: 적 데이터 `ccTimeMul` 0.5(스턴·속박·빙결 시간 ×0.5 — `status.js` `applyShock`·`applyFreeze`, `Enemy.bind`, 당기기 경직 `chain.js`), `slowMul` 0.5(둔화 강도 ×0.5 — `speedMul`). 엘리트 보상(최소 희귀 증강·별가루)과 1·2스테이지 엘리트 처치 시 이동 갈래 해금은 아직 없음(상자는 일반 증강 3택1)
- 구현됨(상자, 설계안 '방별 규칙'): 방마다 `C` 타일에 상자(`chest.js`). 적이 남아 있으면 잠김(회색 + 자물쇠), 전멸하면 반짝이고 그 위에서 ↑ 를 누르면 열려 **증강 3택1**(`augments.json` 중 서로 다른 3개, 칸마다 등급을 일반 52 : 희귀 28 : 영웅 15 : 전설 5 로 굴림 — 아래 '증강 목록 개편', `skills.js` `augmentChoices`)이 뜸(고르면 그 방에 그대로 남음). 한 번 열면 빈 상자, 방이 바뀌거나 R 을 누르면 다시 닫힘. **문은 적을 모두 처치하고 방의 상자도 열어야 열림**(잠긴 문 앞에서 이유를 알려 줌, 상자가 없는 방은 그대로). 후보가 없으면 빈 상자. 엘리트/보스 보상(최소 희귀·별가루)·나머지 증강 풀은 아직 없음
- 구현됨(태그 표기·툴팁, `tagUI.js`·`game.json` `tagInfo`): 증강 카드(아래)·Tab 창(증강 옆, 아래 '태그' 줄에 개수·단계)에 `#구속` 처럼 색으로 표기하고, 마우스를 올리면 1/3/5개 공명 효과 툴팁(도달 단계는 밝게). 태그 공명은 끝부분 적중뿐 아니라 **몸통 적중(`bodyHit`, 확률 절반)** 에서도 발동
- 구현됨(증강 목록 개편, Claude Docs '증강 목록' 반영, 수치 `augments.json`·`tags.json` `aug`·`player.json`): 증강은 두 종류 — **등급 굴림형**(근력 단련·바람걸음·흡혈·철벽·조임목: `rarity` 없음, text·effects 가 [일반, 희귀, 영웅] 배열)과 **고정 등급형**(태그 증강: `rarity` 0일반·1희귀·2영웅·3전설, text 한 줄·effects 한 묶음). 상자 후보는 칸마다 등급을 52/28/15/5 로 굴리고 그 등급의 증강을 서로 다르게 고름(`skills.js` `augmentChoices`, 고정 등급형은 자기 등급 칸에만, 등급 굴림형은 전설 제외). `unique` 증강은 한 판에 한 번, 가지면 후보에서 빠짐 — **전설 전부와, 발동·규칙 효과가 있는 서리 감전·잿더미·냉기 전도·파쇄·연쇄 속박·사슬 폭죽·연쇄 처형·바람걸음**(문서 '고유 증강': 고유는 등급 하나로 고정, 순수 수치형만 중복 가능). **공명 카운트**: `tags` 배열의 태그마다 +1, 서로 다른 증강만 셈(같은 증강 중복 획득은 1), 조합 증강은 붙은 태그마다 +1 (`computeStats`). 태그 증강(수치는 문서 일반 기준): **번개** 전류(일반, 번개 효과 피해 +15%)·정전기(일반, 스턴 적 치명타 +10%)·도체(희귀, 연쇄 거리 +40%)·서리 감전(영웅 번개+얼음, 둔화·빙결 적이 번개 맞으면 연쇄 +2)·폭풍의 눈(전설, 5초마다 무작위 적에게 낙뢰 — **낙뢰는 번개 공명(스턴·연쇄)을 100% 발동**, 연쇄는 다시 낙뢰를 부르지 않음. 보스 그로기 게이지는 보스가 없어 아직 없음), **불** 장작(일반, 화상 +1초)·발화(일반, 발동 확률 +5%p)·연료(희귀, 화상 적 피해 +15%)·잿더미(희귀, 화상으로 죽은 적이 불길 장판)·정화의 불꽃(전설, 화상 적 1명당 피해 +3% 최대 +30%), **얼음** 동상(일반, 둔화 적 치명타 +10%)·서리(일반, 빙결 +0.5초)·한기(희귀, 둔화 -30%→-45%)·냉기 전도(희귀, 둔화 주변 전파)·파쇄(영웅, 빙결 적을 공격하면 깨져 범위 피해)·한겨울(전설, 모든 적 상시 15% 둔화·피해 +10%), **구속** 단단한 매듭(일반, 속박 +0.3초)·포획자(희귀, 묶인 적 처치 시 당기기·대시 대기 -1.5초 — 보조 스킬 대용)·연쇄 속박(희귀, 속박 시 20% 로 인접한 적도 속박)·사슬 폭죽(영웅, 묶인 적이 죽으면 폭발)·죄수의 연대(전설, 묶인 적 피해의 30% 공유), **처형** 사냥꾼의 촉(일반, 체력 절반 이하 +15%)·끝맺음(일반, 체력 25% 이하 치명타 +15%)·갈증(희귀, 처형 후 3초 공격 속도 +20%)·연쇄 처형(희귀, 처형으로 죽은 적 주변 체력 8% 감소). **아직 없음**(시스템 부족): 과부하(연쇄 5번), 연소(독·지속 피해 태그), 선고(표식 판정 규칙 불명확), 사신의 계약(보스 없음), 공용 풀 31개. 치명타는 임시 시스템(`critMul` 1.5, `Enemy.hooks.critChance`)
- 구현됨(증강 5종, 설계안 '무기·증강 설계안', 수치 `src/data/augments.json`, 등급 일반/희귀/영웅): **근력 단련**[공격력] 공격력 +10/15/20% (스탯 `damageBonus` 가산 → `player.chainDamage`·`chargeDamageMul` 에 곱해져 휘두르기·스킬 피해 모두), **바람걸음**[이동] **고유·희귀 등급 고정**, 대시 재사용 대기 -30% 만 줌(`dash.cooldown`·`chain.rechargeTime` 곱해 HUD 쿨타임·충전에 그대로 반영; 이전의 등급별 -20/30/40%·영웅 '대시 후 첫 공격 강화'는 문서 변경으로 제거 — `dash.afterDashBonus` 스탯은 남아 있으나 안 씀), **흡혈**[흡수] **일반 몬스터 처치 시 15% 확률(`healChance`)로 체력 1/2/3 회복(`healOnKill`), 방(맵)당 최대 3회(`healRoomCap`, `player.roomHeals`), 졸개·소환물(적 데이터 `minion: true`) 제외**(`Enemy.die` → `player.onKill`), **철벽**[방어] 피격 후 무적 시간 +0.3/0.5/0.8초(`hurt.invincibleTime` 하나의 스탯 — 저주 광기의 서약(절반)도 같은 값을 건드림), **조임목**[구속] 속박(`bindTimer`) 중인 적에게 피해 +15/25/35%(`Enemy.takeHit` 에서 속박 중 검사, `bindDamageBonus`), 영웅은 속박 시간 +0.5초(`bindTimeBonus`, 구속 태그와 합산). 보유 증강은 `skillTree.augments` 에 쌓이고 판을 처음부터 다시 하면 초기화, 오른쪽 위 목록에 `근력 단련 (희귀)` 처럼 표시. **플레이어 체력**(기본 `maxHp` 7): 피격 때 `hurt.damage`(1) 만큼 줄고 흡혈로 회복, **하단 HUD 슬롯 바로 아래에 하트 줄**(최대 체력 칸 수, 남은 체력만큼 빨간 하트, 잃은 칸은 빈 하트: `hudSlots.js`, 터치는 슬롯과 같은 비율). 사망·게임오버는 아직 없음(0 에서 멈춤). 태그 5종은 K 스킬 트리(테스트용)에만 남음
- 구현됨(스테이지 시작 갈래 선택, 설계안 '런 진행·갈래 선택 규칙'): 갈래 선택방은 없고, **스테이지가 시작될 때(메뉴 시작 배너 직후, R 로 처음부터 다시 할 때도) 무기 갈래를 하나 고름**(`game.json` `stageStartPicks` 1 — 설계안 기본 3회는 스테이지가 3개일 때, 메타 해금 +2 는 저장 방식이 미정이라 아직 없음). 고르면 그 갈래의 다음 단계를 받음. 후보(`skills.js` `branchChoices`): **첫 선택은 이동 갈래를 뺀 결박·투척·분동 1단계를 모두 보여 주고 직접 고름**. 그 뒤엔 항상 2개: 한 칸은 **가장 높은 단계까지 키운 갈래의 다음 단계(확정, 같은 단계가 여럿이면 그중 무작위)**, 나머지 한 칸은 키우지 않는 갈래에서 무작위(없으면 키우는 다른 갈래 중 무작위). 3단계를 완성한 갈래는 빠지고(사슬 갈래는 3단계 완성이 하나뿐), 키우는 갈래가 전부 완성됐으면 두 칸 모두 무작위. **이동 갈래는 후보에 안 나옴**(설계안: 1·2단계는 엘리트 처치 해금, 3단계는 3스테이지 상점 구매 — 엘리트·상점이 없어 아직 얻을 방법이 없음, K 트리에서만). 방 조각으로 이어지는 스테이지(버려진 감옥)에서만 적용(결박 시험장 등 테스트 맵 제외)
- 구현됨(게임 오버, `run.js` `enterGameOver`·`updateGameOver`, `menuUI.js` `drawGameOver`): 체력이 0 이 되면 모드 `gameover`(게임 정지, K·Tab 막음) + 어두운 붉은 막·"게임 오버"·도달한 방 번호. `gameOverDelay`(0.8초) 뒤 Enter/Space/X/클릭으로 다시 시작(스킬·증강 초기화). 메뉴로 시작했으면 같은 스테이지를 새로 시작(방 순서 새로 뽑음·갈래 선택), Esc = 스테이지 선택, `?level=` 직접 시작은 `resetRun`(R 과 동일)
- 구현됨(상태 창, Tab): 플레이 중 **Tab**(모바일 '정보' 버튼)으로 열면 게임이 멈추고(모드 `status`) 왼쪽에 **보유 증강**(이름·`태그 · 등급`(등급 색)·효과 문구), 오른쪽에 **현재 스탯**(체력, 공격력 보너스, 사슬 데미지, 대시 재사용 대기, 사슬 대시 충전 시간·수, 대시 후 첫 공격 강화, 당기기·차징 재사용 대기, 처치 시 회복, 피격 후 무적 시간, 속박 추가 피해·시간, 이동 속도, 점프 횟수), 아래에 보유 스킬이 나옴. 기본값에서 달라진 스탯은 노란색 `기본 → 현재` 로 강조(`statusUI.js`, 목록은 `game.json` `statusStats`: label·path·fmt(num/pct/sec)·hideZero·when). Tab/Esc 로 닫음. **증강 목록은 8개씩 보이고 마우스 휠·↑↓·터치 세로 드래그로 스크롤**(오른쪽에 스크롤 막대·`3–10 / 12` 위치 표시, `statusUI.js` `scrollStatus`, 입력은 `main.js`)
- 구현됨(선택 창 입력): 갈래 선택·증강 선택 창에서 **마우스는 카드를 한 번 클릭하면 바로 확정**하고, **마우스를 올린 카드는 선택 표시를 가져가며 조금 커지고 나머지 카드는 그만큼 줄어듦**(줄 전체 폭 고정, `game.json` `choiceHoverGrow` 0.12·`choiceHoverEase` 0.25로 부드럽게, 카드 위에서 커서가 손가락 모양: `skillUI.js` `drawChoicePanel`, `run.js` `updateChoice`). **터치는 카드를 탭하면 선택 표시, 같은 카드를 한 번 더 탭하면 확정**(실수 방지, 클릭 이벤트의 `pointerType` 으로 구분). 키보드(1·2·3/←→/Enter)는 그대로, 안내 문구는 입력 방식에 맞게 바뀜
- 구현됨(시작 화면): 주소에 `?level=` 이 없으면 '게임 시작' 버튼(Enter/Space/X/클릭) → 스테이지 선택(↑↓ + Enter 또는 클릭, 목록 `game.json` `stageMenu`) → **스테이지 이름 배너**(큰 제목 = 스테이지 이름, 작은 소제목 = 맵 이름(`game.json` `roomNames`, 방 조각이 아니면 스테이지 `sub`). `stageIntroTime` 2.2초, 그동안 적·플레이어 정지 = 갑작스러운 공격 방지. **다음 방으로 넘어갈 때마다 다시 재생**) → 플레이. 플레이 중 Esc = 스테이지 다시 고르기. `?level=` 이 있으면 메뉴·배너(방 전환 포함) 없이 바로 시작(회귀 재생·테스트용, `introEnabled` 는 메뉴에서 시작해야 켜짐). 모드 `menu`/`intro` (`main.js`).
- 구현됨(화면 위 시야 + 하단 UI 띠, `main.js`·`game.json` `uiBandHeight` 80): 화면(960×540) 아래 80px 는 하단 HUD(슬롯·하트) 띠로 비우고 **위에 경계선(2px)** 과 어두운 배경을 그려 구분함. 월드는 그 위 시야(460px) 안에만 그려(clip) 몬스터가 HUD 에 가려지지 않음. 방이 시야보다 높으면(2층 감시대·사형 집행실 16타일 = 512px 등) 플레이어를 따라 위아래로 부드럽게 움직이고(`cameraFollow`), 낮은 방(독방 복도 12타일 = 384px 등)은 바닥이 띠 바로 위에 붙음(위쪽은 빈 공간). 슬롯은 PC 48px(터치는 CSS 36px, 세로 위치는 PC 와 같이 띠 안)·하트 12px 로 띠 안에 맞춤. 가로는 그대로
- 구현됨(하단 HUD 슬롯, 설계안 'hud.html 시안'): 화면 왼쪽 아래에 공격(X)·당기기(C)·대시(Shift) 3칸(`hudSlots.js`). 아이콘, 오른쪽 아래 키, 재사용 대기 중엔 어두운 부채꼴 + 남은 초, 마우스를 올리면 툴팁(이름·키·설명·쿨타임). 공격: 쿨타임 없음, 관성 스킬이 있으면 칸 아래에 관성 칸(최대 5, 최대면 밝게)과 툴팁 안내. 당기기: `pullChain.cooldown`. 대시: 사슬 대시면 충전 수 배지(왼쪽 위)와 충전이 0일 때만 부채꼴·숫자. 이름·키·설명은 `game.json` `hudSlots`, 쿨타임 값은 플레이어 수치에서 읽음. 터치 기기에서는 툴팁 없음, 슬롯은 이동 패드(DOM `[data-dpad]`) 오른쪽 바닥 빈 공간에 패드 바닥 높이로 놓음(화면 픽셀 48px 크기, 캔버스 축소율에 맞춰 환산).
- 아직 없음: 서로 다른 방(맵), 적 4종째(방패형·비행형 등), 공용 증강 풀 나머지(능력치형·태그 풀 30개, 전설 등급), 튜닝 패널.
