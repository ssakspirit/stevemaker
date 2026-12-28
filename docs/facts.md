# 실측·확인 기록

게임에서 직접 재 봤거나 공식 문서 전체 페이지로 확인한 사실만 적는다. 항목마다 **언제, 어느 버전에서, 어떻게** 알았는지 남긴다. 추측은 맨 아래 "아직 확인하지 않은 것"에 둔다.

## Script API (stable 전용)

| 사실 | 근거 |
|---|---|
| 에듀 월드 설정에는 "베타 API" 실험 토글이 없다. 실제로 있는 베타 버전(`2.9.0-beta`)을 요청해도 불러와지지 않는다 | 에듀 실측, 2026-07-15 |
| `world.beforeEvents.chatSend` / `world.afterEvents.chatSend` 는 stable 채널에 없다(일반 베드락도 마찬가지) | 공식 문서 전체 페이지, 2026-07-15 |
| `world.beforeEvents.playerPlaceBlock` 은 실험 전용, `afterEvents.playerPlaceBlock` 은 stable | 공식 문서, 2026-07-15 |
| `playerBreakBlock` 은 before·after 모두 stable | 공식 문서, 2026-07-15 |
| `@minecraft/server` 1.19.0 이 에듀 1.26.34 에서 불러와진다 | 빛누리 BP 실측, 2026-12-20 |
| `@minecraft/server` 2.4.0 과 `@minecraft/server-ui` 2.0.0 이 에듀 1.26.34 에서 실험 기능 없이 불러와진다(2026-12-28 까지의 기준선) | Village Square 월드(CrackedCubes 제작 에듀 월드 템플릿) 실측, 2026-12-27. 매니페스트가 두 모듈을 요구하고 level.dat 에 실험 기능 사용 기록이 없으며, 시작 버튼·주민 대화·컷신이 동작했다 |
| `@minecraft/server` 2.8.0 과 `@minecraft/server-ui` 2.1.0 을 요구한 팩이 에듀 1.26.34 에서 실험 기능 없이 불러와진다. `CustomForm`·`MessageBox`·`ObservableNumber`·`ObservableString`·`ObservableBoolean`·`DataDrivenScreenClosedReason` 이 있다 | 에듀 1.26.34 실측, 2026-12-28. 버전 조합만 다른 시험 팩 4개(server 2.4.0·2.8.0 × server-ui 2.0.0·2.1.0)가 모두 불러와져 채팅과 콘텐츠 로그에 `typeof` 를 찍었다 → **기준선**은 `@minecraft/server` 2.8.0, `@minecraft/server-ui` 2.0.0. `server-ui` 는 2.1.0 에서 더해진 DDUI 가 에듀에서 뜨지 않아 올리지 않았다 |
| 게임은 매니페스트에 적은 모듈 버전을 같은 주 버전에서 자기가 가진 가장 높은 것으로 올려서 불러온다. 에듀 1.26.34 는 2.x 를 `server` 2.8.0·`server-ui` 2.1.0 으로, 1.x 를 1.19.0·1.3.0 으로 올린다 → 적은 버전은 "이 이상이 있어야 한다"는 뜻이고 쓸 수 있는 API 를 좁히지 않는다. `server-ui` 2.0.0 을 적은 팩에도 `CustomForm` 이 있다 | 콘텐츠 로그의 `promoted [@minecraft/server] from [2.4.0] to [2.8.0]`, 2026-12-28. 시험 팩을 붙이기 전(2026-12-27)에도 smtest BP 혼자 같은 줄이 찍혔으므로 다른 팩 때문에 올라간 것이 아니다 |
| `CustomForm.show()` 는 에듀 1.26.34 에서 창을 띄우지 못했다. 다른 화면이 없을 때 부르면 창이 보이지 않고 약속(Promise)이 끝나지 않는다(오류도 없어서 `await` 뒤의 코드가 돌지 않는다). 채팅창이 열려 있으면 `CustomForm`·`MessageBox` 모두 `UserBusy` 가 돌아온다 → 에듀에서는 DDUI 대신 `ActionFormData`·`ModalFormData`·`MessageFormData` 를 쓴다 | 에듀 1.26.34 실측, 2026-12-28. 웅크리기로 불러 봄(시험 팩 `smuid BP`, 공식 문서 예제와 같은 꼴). `ui/` 를 고친 smtest RP 가 붙은 월드와, 다른 팩이 하나도 없는 월드에서 결과가 같았다. 뒤쪽 월드에서는 9초 동안 응답이 없었고 `isShowing` 확인 뒤 `form.close()` 를 부르자 `ServerClosed` 로 약속이 끝났으며, 바로 이어 부른 `ActionFormData` 는 열려서 단추가 눌렸다. 창이 안 보이는 동안에도 `form.isShowing()` 은 `true` 였으므로 이것으로 가려낼 수 없다. 같은 팩을 베드락 1.26.71 에 복사해 부르면 `CustomForm` 창이 열리고(1초마다 글이 바뀜) 닫은 뒤 `MessageBox` 도 열린다 → 스크립트가 아니라 에듀 탓이다. 검증기가 오류로 막는다(baseline.json `edu_broken_api`) |
| 2.x 는 스크립트를 월드보다 먼저 불러온다. 파일 맨 바깥에서 되는 것은 이벤트 `subscribe`/`unsubscribe`, `system.run`·`runInterval`·`runTimeout`·`runJob`·`clearRun`·`waitTicks`, 커스텀 컴포넌트 등록뿐이고 `world` 의 나머지는 오류가 난다 → 초기화는 `world.afterEvents.worldLoad` 안에서 | 공식 문서 Scripting V2 Overview 전체 페이지, 2026-12-27 |
| 2.0.0 에서 없어지거나 바뀐 것: `runCommandAsync` 삭제, `worldInitialize` → `world.afterEvents.worldLoad`·`system.beforeEvents.startup`, `isValid()` 함수 → `isValid` 속성, `applyKnockback` 인자 변경. 1.x 를 선언한 팩은 예전 방식 그대로 돈다 | 공식 문서 Scripting V2 Overview·changelog, 2026-12-27 |
| 스크립트끼리 불러올 때 `import … from "./utils"` 처럼 확장자 `.js` 를 빼도 된다 | Village Square 실측(스크립트 30개가 모두 이렇게 쓴다), 에듀 1.26.34, 2026-12-27 |
| `chatSend`(before·after)와 `beforeEvents.playerPlaceBlock` 은 2.x 에서도 실험 전용이다 | 공식 문서 WorldBeforeEvents 전체 페이지, 2026-12-27 |
| `Player.spawnParticle` 로 띄운 입자는 그 학생에게만 보인다 | 에듀 1.26.34 실측, 2026-12-20 |
| stable 추가 버전: `Dimension.fillBlocks` 1.16.0 · `BlockVolume` 생성자 1.15.0 · `system.runJob` 1.12.0 · `scriptEventReceive` 1.4.0 · `Entity.teleport` 1.3.0 · `runCommand` 1.2.0 · `getRotation` 1.6.0 · `clearRun` 1.1.0 · `Dimension.getBlock` 1.1.0 | 공식 changelog, 2026-10-07~09 |
| `Dimension.isChunkLoaded` 는 2.3.0 부터 → 기준선에서는 `getBlock` 을 try/catch 해서 청크가 불러와졌는지 판정한다 | 공식 changelog, 2026-10-07 |
| (1.x) 스크립트가 불러와진 직후(1틱 뒤)에 `world.getDimension()`·`runCommand()` 를 부르면 조용히 실패할 수 있다 → `system.runTimeout(fn, 20)` 으로 늦춘다 | 에듀 실측, 2026-07-15 |
| 에듀는 콘텐츠 로그를 보기 어렵다 → 오류는 try/catch 로 잡아 채팅으로 보여 준다 | 에듀 실측, 2026-07-15 |
| 스크립트·매니페스트는 캐시된다. 재입장만으로 새 코드가 안 먹을 수 있어 매니페스트 버전을 올리고 게임을 완전히 다시 켠다 | 에듀 실측, 2026-07-15 |

채팅 명령 대신 쓰는 방법: `/scriptevent <이름공간>:<이름> [내용]` → `system.afterEvents.scriptEventReceive`.

## 명령·월드

| 사실 | 근거 |
|---|---|
| 같은 이름의 티킹 영역을 `remove` 한 직후 `add` 하면 두 번째부터 청크가 불러와지지 않는다 → 구역마다 다른 이름을 쓰고 끝난 뒤 지운다 | 에듀 실측, 2026-10-08 (독도) |
| 티킹 영역 이름은 영문·숫자만 쓴다 | 에듀 실측, 2026-10-09 (독도) |
| 큰 지형 작업 뒤 저장 전에 게임·PC 를 끄면 일부 구역이 빈다 → 작업 뒤 점검·복구 명령을 둔다 | 에듀 실측, 2026-10-09 (독도) |
| 물을 대량으로 채우면 예약 틱 때문에 월드가 수 GB 로 커질 수 있다(14.3GB → 틱 정리 후 2.1MB) | 2026-10-09 (독도) |
| `/camera` 로 카메라를 멀리 보내도 청크는 플레이어 주변만 불러온다 | 공식 문서, 2026-10-09 |
| `tick.json` 의 함수는 월드가 다 불러와지기 전에도 돈다 | 공식 문서, 2026-12-26 |
| mcfunction 에서는 명령 앞에 `/` 를 쓰지 않는다 | 공식 문서, 2026-12-26 |

## NPC 대화

대화창은 배경이 밝다(사용자 지적).

- **쓰지 않는 색**: §a §b §d §e §f §6 §7 — 밝거나 노랗게 보여 안 읽힌다.
- **쓰는 색**: §1 진파랑 · §2 진초록 · §4 진빨강 · §5 진보라 · §8 진회색 · §c 빨강.
- 이모지(🧩 👋 등)는 나오지 않는다. `← → ✓ ★ • ▶` 같은 기본 기호는 된다.
- 채팅·타이틀은 배경이 어두워 이 제한과 무관하다.

## 게임 폴더 (2026-12-27 이 PC 에서 확인)

- 에듀는 개발 팩과 월드가 같은 `com.mojang` 아래에 있다. 베드락은 개발 팩이 `Users/Shared`, 월드가 `Users/<계정 번호>` 아래에 있다.
- 월드의 적용 목록은 `world_behavior_packs.json`·`world_resource_packs.json` 의 `[{"pack_id", "version"}]` 이다.
- 한 월드에서 같은 UUID 의 팩이 개발 팩 폴더와 월드 안에 함께 있을 수 있고 버전도 다를 수 있다(빛누리 수업용: 개발 팩 1.1.7, 월드 안 1.1.1). 게임이 어느 쪽을 쓰는지는 아직 모른다.
- 에듀 월드의 `db/` 에는 LevelDB 의 `LOCK` 파일이 없다(월드 103개 모두). 이 파일로 월드가 열려 있는지 판단할 수 없다.
- 에듀 1.26.34 는 월드를 열고 있는 동안 `db/` 의 `.log` 와 `MANIFEST-*` 를 잠근다(읽기도 안 된다, 오류 32). `.ldb`·`CURRENT`·`level.dat`·적용 목록 json 은 잠그지 않는다. 게임이 켜져 있어도 닫힌 월드는 아무것도 잠기지 않는다 → 이것으로 열린 월드를 알아본다.
- `sm.py sync` 로 복사한 팩(행동 팩과 리소스 팩)을 `sm.py apply` 로 베드락 월드의 적용 목록에 적으면 불러와진다. 베드락 1.26.71 실측, 2026-12-28, 시험 팩 `smuid BP`(스크립트)와 `smform`(스크립트와 `ui/`).
- `sm.py new` 로 만든 팩을 `sm.py apply` 로 적용 목록에 적으면, 게임을 껐다 켠 뒤 월드에서 불러와진다(함수·스크립트 모두). 게임에서 따로 활성화하지 않아도 된다. 에듀 1.26.34 실측.
- `scripts/` 에 `.ts` 원본이 함께 있어도 게임은 `.js` 를 문제없이 읽는다. 에듀 1.26.34 실측.

## TypeScript (7.1.2, 2026-12-27 이 PC 에서 실행해 확인)

- 타입 정의는 npm 의 `@minecraft/server` 2.8.0(2026-12-28 에 2.4.0 에서 올림), `@minecraft/server-ui` 2.0.0 이다. 딸려 오는 것: `@minecraft/common` 1.3.0, `@minecraft/vanilla-data` 1.26.70.
- 이 타입 정의에는 `console` 이 없다 → `tools/types/globals.d.ts` 에 직접 선언했다. `lib` 에 DOM 을 넣지 않아서 `setTimeout` 같은 것은 "Cannot find name" 으로 잡힌다.
- 2.4.0 과 2.8.0 타입 정의에서 `world.afterEvents.chatSend`, `Player.runCommandAsync` 는 "Property … does not exist" 오류가 난다. stable 에 없는 API 는 타입 검사로도 걸린다.
- `outDir` 을 원본 폴더와 같게 주면 tsc 가 그 폴더를 통째로 검사 대상에서 빼고 오류 없이 끝난다(통과로 보인다) → 결과를 임시 폴더에 받아 옮기고, `--listFiles` 로 원본이 실제로 검사됐는지 확인한다(tools/tsbuild.py).
- TypeScript 7 은 `rootDir` 을 추측하지 않고, `types` 기본값이 빈 배열이며, `strict` 가 기본으로 켜져 있다(공식 문서 6.0 release notes). tsconfig.json 에는 모두 직접 적어 두었다.
- `.ts` 에서 `"./core.js"` 로 불러오면 타입 검사는 `core.ts` 를 찾고, 컴파일 결과에는 `"./core.js"` 가 그대로 남는다.
- `allowJs` 를 켜 두어 `.ts` 가 기존 `.js` 를 불러올 수 있다. 그 `.js` 는 바뀌지 않고 그대로 내보내진다.

## Claude Code 플러그인 (2.1.319, 2026-12-27 이 PC 의 임시 설정 폴더에서 실행해 확인)

- git 배포처에서 설치하면 `plugins/cache/<배포처>/<플러그인>/<커밋>/` 에 복사된다. `package.json` 이 있으면 devDependencies 까지 그 안의 `node_modules` 에 받아 둔다.
- 스킬 본문의 `${CLAUDE_PLUGIN_ROOT}`·`${CLAUDE_PLUGIN_DATA}` 는 불러올 때 실제 경로로 바뀐다. 구분자는 `/` 다.
- `claude plugin marketplace add` 는 `file://` 주소를 받지 않는다.

## 화면·연출 (에듀 1.26.34 게임 안 실측, 2026-12-27, smtest 시험 팩)

실험 기능 없이 리소스 팩만으로 된다. 방식은 Village Square 월드에서 배웠다. `ui/`·`materials/` 를 고친 뒤에는 게임을 껐다 켜서 확인했다.

| 사실 | 메모 |
|---|---|
| 윤곽 테두리: 몸 재질이 스텐실에 표시를 남기고, 부풀린 모형을 `InvertCulling` + `stencilFunc: NotEqual` 로 그리면 몸 바깥에만 선이 생긴다 | 스텐실 없이 그리면 코·턱·팔 안쪽에도 선이 생긴다 |
| `player.setPropertyOverrideForEntity` + `client_sync` 속성으로 테두리를 켜고, `player.spawnParticle` 로 표시·길 안내를 보인다 | 한 사람에게만 보이는지는 여러 명으로 재 보지 않았다 |
| 직접 만든 엔티티에 `"minecraft:npc": {"npc_data": {}}` 를 붙이면 `/dialogue open` 의 NPC 로 쓸 수 있다. 버튼의 `/scriptevent` 를 받아 다음 장면을 열면 창은 그대로 있고 글만 바뀐다 | 누른 사람은 `scriptEventReceive` 의 `initiator`. `ActionFormData` 는 버튼마다 창이 닫혔다 열려 핫바가 비친다 |
| `ui/npc_interact_screen.json` 에서 `npc_screen` 의 `$screen_content` 를 바꾸면 대화창 모양과 위치가 바뀐다 | 그 월드의 모든 NPC 에 적용된다 |
| 에듀의 왼쪽 아래 컨트롤 팁은 `setHudVisibility` 로 전부 숨겨도 남는다. `ui/hud_screen.json` 의 `left_helpers_edu` 에 `#hotbar_visible` 바인딩을 걸면 핫바와 함께 숨는다 | |
| 목표 글(`setActionBar`), 구역에 들어가면 대화 열기, 플레이어별 진행 저장(`player.setDynamicProperty`)을 이어 붙인 이야기 한 편이 돈다 | 견본: `templates/story` |
| `.geo.json` 상자 2개와 코드로 찍은 PNG 로 만든 표지판이 보인다 | |
| `minecraft:npc` 가 붙은 엔티티는 `nameTag` 를 붙여도 머리 위에 "NPC" 로 보였다 | 생성 직후 이름이 덮이는 것으로 짐작. 1초마다 보고 다시 붙이면(`fixNames`) 제 이름으로 나온다 |
| `player.camera.setCamera("minecraft:free", { location, facingLocation, easeOptions })` 로 얼굴 비추기와 컷신이 되고, `camera.clear()` 로 돌아온다. `inputPermissions.setPermissionCategory` 로 그동안 이동·시점을 잠근다 | `camera.ts` |
| `/scriptevent` 로 부른 `ActionFormData` 창이 열린다. 채팅창이 닫히기 전이면 `UserBusy` 로 취소되므로 다시 연다 | `teacher.ts`, server-ui 2.0.0. 취소되는 것은 공식 문서로 알고 넣은 처리 |
| 걸은 자리를 점으로 이어 월드 속성에 저장하고, 가장 짧은 길을 따라 빛이 흐르게 할 수 있다 | `roads.ts`. 혼자 짧은 길로만 확인. 긴 길과 여러 명의 부담은 재 보지 않았다 |
| `BlockPermutation.resolve` 와 `setBlockPermutation` 으로 25×11칸 모형을 세우고, `structureManager.createFromWorld` 로 저장한 원래 땅을 `place` 로 되돌린다 | `tidal.ts` |
| RP `sounds/` 의 한 채널 `.ogg` 가 `sound_definitions.json`(1.20.20)과 `player.playSound` 로 들린다 | `sounds.ts` |
| `client_sync` 정수 속성과 렌더 컨트롤러 그림 배열로 엔티티 그림을 바꾸고, `setPropertyOverrideForEntity` 로 값을 준다 | `words.ts` 낱말 벽 |
| 터에 드나들 때 `setGameMode` 로 모드를 바꾸고, `beforeEvents.playerBreakBlock`·`playerInteractWithBlock` 을 취소해 정한 칸 밖의 부수기와 놓기를 막는다 | `plots.ts`. 혼자 확인. 여러 명으로는 재 보지 않았다 |
| `Dimension.fillBlocks` 로 터를 고르고 `ModalFormData` 슬라이더, `MessageFormData` 확인 창을 쓴다 | `plots.ts`, `teacher.ts`, `home.ts` |
| 직접 만든 아이템(형식 1.21.100)이 실험 기능 없이 나오고 `world.afterEvents.itemUse` 로 쓰임을 안다 | `home.ts` |
| `getBlockFromRay` 를 아래로 쏘아 바닥 높이를 재고 안내하는 빛을 그 위에 놓는다 | `ground.ts`. 반 블록과 계단에서 재는 정확도는 따로 보고받지 않았다 |
| `minecraft:boss` 를 붙인 보이지 않는 엔티티의 체력을 `setCurrentValue` 로 바꿔 화면 위 점수 막대로 쓴다. 클라이언트 엔티티는 이름만 적는다 | `boards.ts`. 막대 글이 `boss.name` 인지 `nameTag`(점수 숫자)인지는 따로 보고받지 않았다 |
| `root_panel` 에 `hud_title_text_factory` 를 하나 더 넣으면 타이틀을 다른 자리에 그릴 수 있다. 앞 두 글자(`'%.2s' * #hud_title_text_string`)로 가려내 구석 알림으로 쓴다 | `popup.ts`. 방식은 체스 월드에서 배우고 글과 화면은 새로 만들었다. 부제는 `#hud_subtitle_text_string` |
| 판의 블록을 눌러 칸을 고르고(`playerInteractWithBlock`, `entityHitBlock`), 1틱마다 `teleport` 해 로봇을 칸 따라 옮긴다 | `boards.ts`. 맨손인지, 크리에이티브인지 모험인지는 나누어 보고받지 않았다. 혼자 확인 |
| 상자 UV 의 윗면은 앞(-z)에 선 사람에게 바로 읽힌다. 14칸 길이의 납작한 모형으로 바닥에 숫자를 깐다 | `rim` 엔티티 |
| 점수판을 `world.scoreboard.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar)` 로 화면 오른쪽에 띄우고, 이름(글자)만으로 모둠 점수를 올린다. 이름에 색 기호를 넣는다 | `match.ts`. 사용자가 한 판을 해 보고 "잘 된다"고 함. 여러 학생이 함께 한 것은 아직 없다 |
| 상자가 없는 빈 모형에 `minecraft:nameable` 의 `always_show` 를 켠 엔티티를 두고 `nameTag` 로 글자를 띄운다 | `label` 엔티티, `match.ts`. 위와 같음. 글자가 읽기 쉬운지는 따로 보고받지 않았다 |
| 컷신을 도중에 그만두게 하기(`skipPlay`), `fireworks_rocket` 을 `spawnEntity` 로 쏘기 | `camera.ts`, `match.ts`. 위와 같음. 둘을 따로 보고받지는 않았다 |
| 정수 속성으로 그림 14장 가운데 하나를 고르는 납작한 카드 엔티티를 세우고, 눌러서 상태를 바꾼다. 오른쪽 단추는 `beforeEvents.playerInteractWithEntity`(취소), 왼쪽 단추는 `afterEvents.entityHitEntity`. `minecraft:interact` 의 `interact_text` 를 둔다 | `card` 엔티티, `train.ts`. 2026-12-28 사용자가 해 보고 "잘 된다"고 함. 마우스로 했는지 터치로 했는지는 따로 보고받지 않았다. 여러 학생이 함께 한 것은 아직 없다 |
| 로봇이 카드를 머리 위에 들고 말풍선 글자와 함께 옮겨 간다(1틱마다 셋을 `teleport`) | `train.ts`. 위와 같음. 말풍선이 읽기 쉬운지는 따로 보고받지 않았다 |
| `player.inputInfo.lastInputModeUsed` 로 마우스·터치·게임패드에 따라 조작 안내를 바꾼다 | `press.ts`. 월드에서 오류 없이 도는 것까지. 기기마다 맞는 말이 나오는지는 보고받지 않았다 |
| 누른 블록과 면(`playerInteractWithBlock`)을 받아 스크립트가 `fillBlocks` 로 블록을 쌓고, `entityHitBlock` 으로 뺀다. 게임 모드를 바꾸지 않는다 | `cubes.ts`. 2026-12-28 사용자가 해 보고 "잘 된다"고 함. 왼쪽 단추로 빼기, 터치로 꾹 눌러 빼기, 어느 게임 모드였는지는 따로 보고받지 않았다. 여러 학생이 함께 한 것은 아직 없다 |
| 정수 속성으로 바닥의 수를 바꾸고(0 이면 투명한 그림), 위·앞·옆으로 카메라를 옮겨 본 모습을 보여 준다 | `digit` 엔티티, `cubes.ts`. 위와 같음. 둘을 따로 보고받지는 않았다. 위에서 본 모양 그림판은 사용자가 "잘 보인다"고 함(2026-12-28) |
| `ui/server_form.json` 에서 `main_screen_content` 의 공장(`server_form_factory`)이 `long_form` 대신 우리 패널을 만들게 하고, 그 안에서 제목 앞 두 글자(`'%.2s' * #title_text`)로 게임의 원래 창과 우리 창 가운데 하나만 보이게 하면 `ActionFormData` 를 다른 모양으로 그릴 수 있다(그림 카드 네 장). 단추는 공장 이름 `buttons` 와 `collection_name: form_buttons`, 누름은 `button.form_button_click` 과 `collection_details` 바인딩, 그림은 `#form_button_texture` → `#texture`, 본문은 `#form_text` | `pick.ts` · RP `ui/server_form.json`, `ui/__NS___pick.json`. 에듀 1.26.34, 2026-12-28, 시험 팩 `smform`(채팅을 거치지 않고 웅크리기로 불렀고, 제목은 표시 뒤에 글이 더 있었다). 카드 창이 그려지고 누른 카드의 번호가 돌아왔다. 표시가 없는 `ActionFormData` 와 `ModalFormData` 는 원래 모양 그대로였다. 사용자가 세 창을 해 보고 "다 잘 된다"고 함. 방식은 Village Square 월드에서 배우고 화면은 새로 만들었다. 에듀의 기본 `server_form.json` 공장에는 `long_form`·`custom_form` 둘뿐이다(게임 설치 폴더의 파일을 읽음). 같은 날 견본으로 만든 팩(`smpick`, `sm.py new --story`)에서 `/scriptevent sp:pick` 으로 불러 카드를 고르면 번호가, 고르지 않고 닫으면 `undefined` 가 돌아왔고(X 와 Esc 를 한 번씩 부탁해 닫힘이 두 번 왔다. 어느 쪽이 어느 것인지는 따로 보고받지 않았다), 같은 월드의 교사 메뉴는 원래 단추 창 모양이었다. 베드락 1.26.71 에서도 같은 날 `sm.py sync` 로 복사한 시험 팩 `smform` 으로 카드 창, 표시가 없는 단추 창, 입력 창이 모두 떴다(사용자가 해 보고 "다 잘 된다"고 함. 화면은 따로 받지 않았다). 카드가 4장이 아닐 때, 긴 글, 터치는 보지 않았다 |

## 어전대회 작업 기록 (에듀, 2026-10~11)

「경복궁 어전대회」 월드를 만들 때 남긴 작업 기록(그 저장소의 CLAUDE.md, 커밋 글, 작업 메모)에서 2026-12-27 에 옮겼다. 게임 버전은 기록에 없다. 여기서 다시 재지는 않았다. 쓰는 법은 [world.md](../skills/stevemaker/references/world.md).

| 사실 | 근거 |
|---|---|
| 고친 리소스 팩의 UUID 가 원작과 같으면, 원작을 해 본 기기는 팩을 받지 않고 원작 그림을 보인다. 새 UUID 로 고쳤다 | 일부 접속자에게서 나타나 고침, 2026-10-19. 고친 뒤 다시 확인했는지는 기록에 없다 |
| `playsound` 가 들리는 거리는 명령의 음량과 최소 음량이 정한다. 음량 1 은 16칸쯤. 소리 정의의 `is3D: false`, `min_distance`·`max_distance` 는 효과가 없었다 | 게임 안 시험, 2026-10-19 |
| `execute as @a run playsound … @a` 는 사람 수만큼 겹쳐 울린다 | 명령을 읽고 판단해 고침, 2026-10-19 |
| `schedule on_area_loaded` 가 든 함수는 불러와지지 않았다. 다른 개발 팩(`bp0`)에도 이 명령이 있어, 언제나 그런지는 모른다 | 2026-10-04 |
| `/structure load` 는 불러오지 않은 곳에서 조용히 실패한다. 120칸쯤 떨어진 조각이 빠졌다 | 2026-10-04 |
| 게임이 켜져 있는 동안 불러온 구조물을 기억한다. 같은 이름으로 고친 조각을 놓으면 옛것이 놓인다(11칸 어긋남) | 2026-10-04 |
| `event entity … despawn` 은 바로 끝나지 않는다. 같은 틱에 새 엔티티를 `c=1` 로 골라 태그를 붙이면 사라질 엔티티에 붙을 수 있다 | 저장된 월드로 확인, 2026-11-04 |
| 함수의 한 줄이라도 읽지 못하면 그 함수 전체가 없는 것이 된다. `min_engine_version` 1.20.13 에서 `hasitem={…,quantity=0,slot=…}` 줄이 그랬다 | 콘텐츠 로그, 2026-10-19 |
| 콘텐츠 로그는 `minecraftpe/options.txt` 의 `content_log_file`·`content_log_gui` 로 켠다 | 2026-10-19 |

## 아직 확인하지 않은 것

- Cowork 에서 플러그인의 스크립트가 이 PC 의 게임 폴더에 쓸 수 있는지.
- 그림 카드 창의 `ui/server_form.json` 을 넣은 베드락 월드에서 DDUI 창(`CustomForm`)이 그대로 뜨는지. 베드락의 기본 UI 파일은 묶여 있어 읽지 못했다. 이 저장소의 팩은 DDUI 를 쓰지 않는다.
- 이야기 견본 전체(`sm.py new --story`)를 `sync` 로 복사해 베드락에서 돌려 보는 것. 작은 시험 팩(`smuid BP`, `smform`)만 해 보았다.
- `sm.py mcworld` 로 묶은 파일을 게임에서 가져올 수 있는지.
- 개발 팩과 월드 안 사본의 버전이 다를 때 게임이 어느 쪽을 쓰는지.
- 베드락이 월드를 열고 있을 때도 `db/` 의 파일이 잠기는지. 확인할 때까지 베드락 월드에서는 게임이 켜져 있으면 사용자에게 월드를 닫았는지 묻는다.
- Village Square 가 쓰는 개별 기능 가운데 직접 써 보지 않은 것(커스텀 명령 `customCommandRegistry`)이 에듀에서 되는지. 모듈이 불러와지는 것까지만 확인했다.
- `MessageBox` 를 에듀에서 빈 화면에 따로 띄우면 어떻게 되는지. 채팅창이 열려 있을 때 `UserBusy` 가 오는 것만 보았다. `CustomForm` 과 같은 DDUI 창이라 안 뜰 것으로 짐작한다.
- 1.26.34 보다 높은 에듀에서 DDUI 창이 뜨는지. 에듀가 올라가면 다시 잰다.
- 에듀 1.26.34 가 가진 것보다 높은 버전(`@minecraft/server` 2.9.0, `@minecraft/server-ui` 2.2.0)을 적으면 어떻게 되는지. 올려 주는 곳이 2.8.0·2.1.0 이라 없을 것으로 짐작한다.
- 1.26.34 보다 낮은 에듀가 2.x 모듈을 어디까지 가졌는지. 기준선을 올리면 그 버전에서는 팩이 불러와지지 않을 수 있다.
- `/function` 으로 부른 `scriptevent` 의 `sourceEntity` 가 그 플레이어로 오는지(아니면 답이 모두에게 간다).
- 베드락에서 에듀 전용 기능(`/ability`, `/codebuilder`, 에이전트, 허용·거부·경계 블록 등)이 어떻게 되는지. 검증기는 베드락 공식 명령 목록에 없는 명령을 "참고"로만 알린다.
