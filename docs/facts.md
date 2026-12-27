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
| `Player.spawnParticle` 로 띄운 입자는 그 학생에게만 보인다 | 에듀 1.26.34 실측, 2026-12-20 |
| stable 추가 버전: `Dimension.fillBlocks` 1.16.0 · `BlockVolume` 생성자 1.15.0 · `system.runJob` 1.12.0 · `scriptEventReceive` 1.4.0 · `Entity.teleport` 1.3.0 · `runCommand` 1.2.0 · `getRotation` 1.6.0 · `clearRun` 1.1.0 · `Dimension.getBlock` 1.1.0 | 공식 changelog, 2026-10-07~09 |
| `Dimension.isChunkLoaded` 는 2.3.0 부터 → 기준선에서는 `getBlock` 을 try/catch 해서 청크가 불러와졌는지 판정한다 | 공식 changelog, 2026-10-07 |
| 스크립트가 불러와진 직후(1틱 뒤)에 `world.getDimension()`·`runCommand()` 를 부르면 조용히 실패할 수 있다 → `system.runTimeout(fn, 20)` 으로 늦춘다 | 에듀 실측, 2026-07-15 |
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

## 아직 확인하지 않은 것

- stevemaker 로 내보낸 팩(`hello`)이 에듀·베드락 게임 안에서 실제로 불러와지는지. 파일이 개발 팩 폴더에 들어간 것까지만 확인했다.
- 지금 베드락 정식판에서 `@minecraft/server` 1.19.0 이 불러와지는지.
- `@minecraft/server-ui` 등 다른 모듈의 에듀 stable 지원 여부.
- `/function` 으로 부른 `scriptevent` 의 `sourceEntity` 가 그 플레이어로 오는지(아니면 답이 모두에게 간다).
- 베드락에서 에듀 전용 기능(`/ability`, `/codebuilder`, 에이전트, 허용·거부·경계 블록 등)이 어떻게 되는지. 검증기는 베드락 공식 명령 목록에 없는 명령을 "참고"로만 알린다.
