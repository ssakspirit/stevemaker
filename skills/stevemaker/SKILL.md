---
name: stevemaker
description: 마인크래프트 에듀케이션·베드락 공통 애드온 월드를 stevemaker 도구(Regolith 기반)로 기획하고 만들고 검증·배포하는 절차. "새 월드 만들자", "애드온 만들어 줘", "수업용 월드", "NPC 대화 추가", "퀘스트·단계 진행 넣어 줘", "에듀에 넣어 줘", "mcaddon 으로 묶어 줘", "기존 팩 가져와" 같은 요청, 또는 worlds/ 아래 팩을 고칠 때 쓴다.
---

# stevemaker 로 월드 만들기

## 도구 부르는 법

이 문서에서 `sm.py …` 라고 쓴 것은 모두 아래 명령이다(PowerShell·Bash 공통, 따옴표 그대로).

```
python "${CLAUDE_PLUGIN_ROOT}/tools/sm.py" --data "${CLAUDE_PLUGIN_DATA}" …
```

| 명령 | 하는 일 |
|---|---|
| `sm.py doctor` | 설치 상태, 게임 폴더, 작업 폴더 확인 |
| `sm.py setup` | TypeScript 와 타입 정의 받기 |
| `sm.py new <id> --title "제목" --ns <이름공간>` | 월드 뼈대 만들기 |
| `sm.py check <id>` 또는 `check --bp <폴더> [--rp <폴더>]` | 검증과 타입 검사만. 게임 폴더는 건드리지 않는다 |
| `sm.py run <id> [default·edu·bedrock]` | 검증하고 게임 개발 팩 폴더로 내보내기 |
| `sm.py watch <id>` | 파일이 바뀔 때마다 run(끝나지 않으므로 백그라운드로) |
| `sm.py pack <id>` | `dist/<id>-<버전>.mcaddon` |
| `sm.py import <id> --bp <폴더> [--rp <폴더>]` | 기존 팩을 복사해 가져오기 |

**작업 폴더**는 월드가 쌓이는 곳(`worlds/<id>/`, `dist/`)이다. 지금 폴더에서 위로 올라가며 `worlds/` 를 찾고, 없으면 지금 폴더가 된다. 다른 곳이면 `--data` 옆에 `--workspace "<폴더>"` 를 더한다. 첫 월드를 만들 때는 어느 폴더에 만드는지 사용자에게 말한다. 바탕화면·홈 폴더처럼 엉뚱한 곳이면 먼저 묻는다.

PC 에서 명령을 실행할 수 없는 환경(claude.ai 채팅 등)이면 기획과 파일 초안까지만 한다. 검증과 내보내기는 Claude Code 에서 해야 한다고 알린다.

## 지켜야 할 것

- **원본은 `worlds/<id>/packs/` 다.** 게임의 `development_*_packs` 폴더는 매번 덮어쓰는 결과물이므로 거기서 고치지 않는다.
- **Script API 는 stable 만.** `-beta` 버전, 베타 API 실험 토글에 기대는 기능은 쓰지 않는다. 에듀는 베타 채널이 막혀 있다.
- **에듀가 기준선이다.** 스크립트 모듈 버전은 `${CLAUDE_PLUGIN_ROOT}/tools/baseline.json` 의 값까지만 쓴다.
- **`${CLAUDE_PLUGIN_ROOT}` 안의 파일은 고치지 않는다.** 플러그인을 업데이트하면 사라진다. 검증기·기준선·뼈대를 고칠 일은 stevemaker 원본 저장소(github.com/ssakspirit/stevemaker)에서 한다. 지금 폴더가 그 저장소면 거기의 CLAUDE.md 를 따른다.
- **게임 안 동작은 여기서 확인할 수 없다.** 파일까지만 검증하고, 게임 안 확인이 남았으면 그렇게 말한다.

## 0. 준비를 확인한다

이 대화에서 처음 쓰면 `sm.py doctor` 를 실행한다. 빠진 것이 있으면 무엇이 왜 필요한지 말하고, 사용자가 좋다고 하면 설치한다.

- Regolith: `winget install Bedrock-OSS.regolith`
- Node.js: `winget install OpenJS.NodeJS.LTS`
- TypeScript·타입 정의가 없거나 기준선과 다름: `sm.py setup`(묻지 않고 해도 된다. 플러그인 데이터 폴더에만 받는다)

## 1. 기획을 받아 적는다

사용자가 생각하는 월드를 듣고, 아래가 비어 있으면 한 번에 묻는다. 이미 말한 것은 다시 묻지 않는다.

- 무엇을 배우는 월드인가, 몇 차시·몇 명이 쓰는가
- 구역(장면)과 순서, 각 구역에서 학생이 하는 일과 통과 조건
- NPC: 누구, 어디, 무슨 말
- 교사에게 필요한 것(현황 보기, 학생 보내기, 모으기, 초기화)
- 에듀 전용 기능(코드 빌더·에이전트 등)을 쓰는가 — 쓰면 그 부분은 베드락에서 안 된다

월드의 지형·건축물은 게임 안에서 만든다. stevemaker 가 다루는 것은 팩(명령·대화·스크립트·블록·텍스처)이다.

## 2. 이름을 먼저 정한다

만들기 전에 표로 정해 사용자에게 보인다. 나중에 바꾸면 월드에 박힌 것과 어긋난다.

- 월드 id·이름공간(영문 소문자, 짧게 — 예: 빛누리는 `bn`)
- 점수판 목표, 태그, 티킹 영역: 모두 `<이름공간>_` 로 시작
- 함수: `functions/<이름공간>/<구역>/<동작>.mcfunction`
- 대화 장면: `scene_tag` 는 `<npc>_<장면>` (팩 전체에서 겹치면 안 된다)
- 스크립트 명령: `/scriptevent <이름공간>:<이름>`

## 3. 뼈대를 만든다

```
sm.py new <id> --title "제목" --ns <이름공간>
```

`scripts/core.ts` 에 오류 보고(`report`), 답하기(`reply`), 명령 등록(`command`)이 있다. 기능은 파일(`.ts`)을 나눠 `main.ts` 에서 import 한다. 불러올 때 이름은 `"./파일.js"` 로 쓴다(내보낼 때 `.js` 로 컴파일된다).

## 4. 만든다

- 명령으로 되는 것은 mcfunction·dialogue 로, 명령으로 안 되는 것(개인별 표시, 좌표 계산, 대량 작업)만 스크립트로 한다.
- 스크립트는 stable 만. 뼈대에 없는 API 를 쓸 때는 `minecraft-scriptapi-verify` 스킬로 확인하고, 추가된 버전이 기준선 이하인지 본다.
- 스크립트는 TypeScript 로 쓰고 `check` 의 타입 검사를 통과시킨다. 타입 오류를 `any`·`@ts-ignore` 로 덮지 않는다. "Property … does not exist" 는 대개 그 API 가 기준선 버전에 없거나 베타 전용이라는 뜻이니 stable 대안을 찾는다.
- 파일 맨 바깥에서는 이벤트 구독과 `system.run*` 만 한다(2.x). 월드를 만지는 초기화는 `world.afterEvents.worldLoad` 안에, 모든 진입점은 try/catch → `report`.
- NPC 대화 글자색은 진한 색만(§1 §2 §4 §5 §8 §c). 이모지 금지.
- 같은 구조가 구역마다 되풀이되면 손으로 복사하지 말고 `packs/data/` 의 자료에서 파일을 만들어 내는 필터를 그 월드 폴더에 두고 `config.json` 에 더한다.
- 이미 실측한 함정은 `${CLAUDE_PLUGIN_ROOT}/docs/facts.md` 에 있다. 작업 폴더에 `docs/facts.md` 가 따로 있으면 그것도 본다. 티킹 영역·대량 지형·캐시를 다룰 때는 먼저 읽는다.

## 5. 검증하고 내보낸다

```
sm.py check <id>     # 오류 0, 타입 검사 통과가 될 때까지
sm.py run <id>       # 에듀·베드락 개발 팩 폴더로
```

경고는 하나씩 보고 고치거나, 그대로 두는 이유를 말한다. 검증기가 못 잡은 문제를 게임에서 만났고 규칙으로 만들 수 있으면 원본 저장소의 검증기에 추가할 거리로 사용자에게 알린다.

Regolith 가 "Safety mechanism stopped" 로 멈추면 게임 폴더에 손으로 만든 같은 이름의 팩이 있다는 뜻이다. 지우지 말고 사용자에게 알린다.

## 6. 게임 안 확인은 사용자에게 넘긴다

여기서는 게임을 볼 수 없다. 무엇을 확인해야 하는지 짧게 적어 준다.

1. 월드에 `<id> BP` 를 넣는다(RP 는 따라온다). 이미 넣은 월드면 게임을 완전히 껐다 켠다.
2. `/function <이름공간>/info` → 함수 팩과 스크립트가 각각 답하는지, 빌드 시각이 방금 것인지.
3. 이번에 바꾼 것을 차례로 해 본다(구체적으로 적어 준다).
4. 에듀와 베드락 둘 다에서.

고친 것이 게임에 안 보이면 `/scriptevent <이름공간>:diag` 로 빌드 시각을 본다. 다르면 게임이 옛 파일을 붙들고 있는 것이니 완전히 껐다 켠다.

사용자가 알려 준 결과는 작업 폴더의 `docs/facts.md` 에 날짜·게임 버전과 함께 적는다(없으면 만든다). 다른 월드에도 쓸모 있는 사실이면 원본 저장소에도 옮길 만하다고 알린다.

## 7. 나눠 줄 때

```
sm.py pack <id>      # dist/<id>-<버전>.mcaddon
```

그 전에 `packs/BP/manifest.json` 과 `packs/RP/manifest.json` 의 버전을 함께 올린다(header, modules, BP 가 RP 를 가리키는 dependencies).
월드 파일(.mcworld)로 내보낼 월드는 그 월드 안의 팩도 최신이어야 한다 — config.json 에 Regolith `world` 대상을 추가해 월드 안으로도 내보낸다.

## 기존 팩을 가져올 때

```
sm.py import <id> --bp "<BP 폴더>" [--rp "<RP 폴더>"]
```

복사만 하고 원본은 그대로 둔다. 가져온 뒤에는 `worlds/` 쪽이 원본이 된다는 것, 게임 폴더의 옛 팩을 치워야 run 이 된다는 것을 사용자에게 알리고 치울지는 사용자가 정한다. 게임 폴더의 기존 팩을 지우는 일은 묻지 않고 하지 않는다.
