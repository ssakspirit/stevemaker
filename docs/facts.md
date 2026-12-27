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
| `@minecraft/server` 2.4.0 과 `@minecraft/server-ui` 2.0.0 이 에듀 1.26.34 에서 실험 기능 없이 불러와진다 → **기준선** | Village Square 월드(CrackedCubes 제작 에듀 월드 템플릿) 실측, 2026-12-27. 매니페스트가 두 모듈을 요구하고 level.dat 에 실험 기능 사용 기록이 없으며, 시작 버튼·주민 대화·컷신이 동작했다 |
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

## Regolith (1.9.0, 2026-12-26 이 PC 에서 실행해 확인)

- 필터의 `script` 는 프로젝트 폴더 밖(`../../tools/…`)을 가리켜도 된다.
- 필터는 `.regolith/tmp` 에서 실행되고 거기에 `BP/ RP/ data/` 가 있다. 설정(`settings`)은 JSON 문자열로 첫 인자에 온다. `ROOT_DIR` 은 config.json 이 있는 폴더.
- `export` 는 배열로 여러 대상을 줄 수 있다. `bpName` 은 식이라 `"project.name+' BP'"` 처럼 쓴다(띄어쓰기 가능).
- 에듀: `"build": "education"`. 기본 경로는 `%APPDATA%\Minecraft Education Edition\…` 이고, 스토어 판은 `.env` 의 `COM_MOJANG_EDU` 로 알려 준다(슬래시 `/` 로 적어도 된다).
- `packs.resourcePack` 을 빼면 BP 만 내보낸다.
- 내보낼 폴더에 Regolith 가 만들지 않은 파일이 있으면 "Safety mechanism stopped Regolith…" 로 멈추고 아무것도 지우지 않는다.
- 필터가 0 이 아닌 값으로 끝나면 내보내지 않는다(검증 오류 → 게임 폴더 그대로).

## TypeScript (7.1.2, 2026-12-27 이 PC 에서 실행해 확인)

- 타입 정의는 npm 의 `@minecraft/server` 2.4.0, `@minecraft/server-ui` 2.0.0 이다. 딸려 오는 것: `@minecraft/common` 1.3.0, `@minecraft/vanilla-data` 1.26.70.
- 이 타입 정의에는 `console` 이 없다 → `tools/types/globals.d.ts` 에 직접 선언했다. `lib` 에 DOM 을 넣지 않아서 `setTimeout` 같은 것은 "Cannot find name" 으로 잡힌다.
- 2.4.0 타입 정의에서 `world.afterEvents.chatSend`, `Player.runCommandAsync` 는 "Property … does not exist" 오류가 난다. stable 에 없는 API 는 타입 검사로도 걸린다.
- `outDir` 을 원본 폴더와 같게 주면 tsc 가 그 폴더를 통째로 검사 대상에서 빼고 오류 없이 끝난다(통과로 보인다) → 결과를 임시 폴더에 받아 옮기고, `--listFiles` 로 원본이 실제로 검사됐는지 확인한다(tools/tsbuild.py).
- TypeScript 7 은 `rootDir` 을 추측하지 않고, `types` 기본값이 빈 배열이며, `strict` 가 기본으로 켜져 있다(공식 문서 6.0 release notes). tsconfig.json 에는 모두 직접 적어 두었다.
- `.ts` 에서 `"./core.js"` 로 불러오면 타입 검사는 `core.ts` 를 찾고, 컴파일 결과에는 `"./core.js"` 가 그대로 남는다.
- `allowJs` 를 켜 두어 `.ts` 가 기존 `.js` 를 불러올 수 있다. 그 `.js` 는 바뀌지 않고 그대로 내보내진다.

## Claude Code 플러그인 (2.1.319, 2026-12-27 이 PC 의 임시 설정 폴더에서 실행해 확인)

- git 배포처에서 설치하면 `plugins/cache/<배포처>/<플러그인>/<커밋>/` 에 복사된다. `package.json` 이 있으면 devDependencies 까지 그 안의 `node_modules` 에 받아 둔다.
- 스킬 본문의 `${CLAUDE_PLUGIN_ROOT}`·`${CLAUDE_PLUGIN_DATA}` 는 불러올 때 실제 경로로 바뀐다. 구분자는 `/` 다.
- `claude plugin marketplace add` 는 `file://` 주소를 받지 않는다.

## 아직 확인하지 않은 것

- Cowork 에서 플러그인의 스크립트가 이 PC 의 게임 폴더에 쓸 수 있는지.
- stevemaker 로 내보낸 팩(`hello`)이 에듀·베드락 게임 안에서 실제로 불러와지는지. 파일이 개발 팩 폴더에 들어간 것까지만 확인했다.
- Village Square 가 쓰는 개별 기능 가운데 직접 써 보지 않은 것(커스텀 명령 `customCommandRegistry`, `ActionFormData`·`MessageFormData` 창, 구조물 배치)이 에듀에서 되는지. 모듈이 불러와지는 것까지만 확인했다.
- `@minecraft/server` 2.5.0 이상과 `@minecraft/server-ui` 2.1.0 이상의 에듀 지원 여부.
- `/function` 으로 부른 `scriptevent` 의 `sourceEntity` 가 그 플레이어로 오는지(아니면 답이 모두에게 간다).
- 베드락에서 에듀 전용 기능(`/ability`, `/codebuilder`, 에이전트, 허용·거부·경계 블록 등)이 어떻게 되는지. 검증기는 베드락 공식 명령 목록에 없는 명령을 "참고"로만 알린다.
