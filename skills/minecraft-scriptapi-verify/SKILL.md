---
name: minecraft-scriptapi-verify
description: Use this skill whenever writing, editing, reviewing, or debugging Minecraft Bedrock/Education Edition Script API code (@minecraft/server, @minecraft/server-ui, @minecraft/server-admin, @minecraft/server-gametest, etc.), whenever advising on a behavior pack's manifest.json "dependencies" versions, or whenever the topic is stable vs beta/experimental API channels, Education Edition scripting compatibility, or a Minecraft addon script silently not working. Trigger on keywords like "Script API", "@minecraft/server", "manifest.json dependencies", "베타 API", "chatSend", "에듀케이션 스크립트", "비헤이비어 팩 스크립트", or when a user reports a Minecraft Script API behavior pack script that isn't executing as expected.
---

# Minecraft Script API 검증 절차

Minecraft Bedrock/Education Edition용 Script API 코드를 작성하거나, 왜 안 되는지 디버깅하거나,
manifest.json의 `dependencies` 버전을 정할 때 반드시 아래 절차를 따른다.

## 🚫 프로젝트 정책 (최우선 원칙): Stable 채널만 사용, 베타/실험 기능 금지

**사용자가 명시적으로 결정한 개발 방침이다 (2026-07-15 확정).** 이 원칙은 아래의 다른 모든 절차보다 우선한다.

- `manifest.json`의 `dependencies`에는 **`-beta`/`-alpha` 접미사가 붙은 버전을 절대 넣지 않는다.** 항상 접미사 없는 stable 버전만 사용한다.
- 월드의 "베타 API(Beta APIs)" 실험 토글에 의존하는 기능은 **애초에 채택하지 않는다.**
- 공식 문서에서 `::: moniker range="minecraft-bedrock-experimental"` 래퍼로 감싸져 있거나 `"This property is still in pre-release"` 경고가 붙은 API는, **버전을 베타로 올리면 될 것 같아도 제안하지 않는다.** stable 채널에 존재하지 않으면 그 기능은 이 프로젝트에서 "사용 불가"로 취급하고, stable로 구현 가능한 대안을 찾는다.
- 예: `world.beforeEvents.chatSend` / `world.afterEvents.chatSend`는 stable 채널에 아예 존재하지 않는 순수 베타 전용 기능이다. 채팅 기반 명령어가 필요하면 `chatSend`를 쓰지 말고, stable로 확인된 대안(예: `/scriptevent` 명령어 브릿지인 `system.afterEvents.scriptEventReceive` — 1.20.30에서 stable로 추가됨, 또는 채팅이 아닌 아이템/블록 상호작용 기반 트리거)을 먼저 검토하고 제안한다. 대안도 반드시 아래 1번 절차(전체 문서 fetch)로 stable 여부를 확인한 뒤 제안할 것 — "아마 stable일 것" 같은 추측 금지.
- 이미 `chatSend` 등 베타 전용 API에 의존하는 기존 스크립트를 발견하더라도, **사용자가 명시적으로 요청하지 않는 한 임의로 리라이트하지 않는다.** 이 정책은 새로 작성/조언하는 코드에 적용되는 것이며, 기존 코드 전체를 이 스킬이 알아서 뜯어고치라는 뜻이 아니다.

**버전 기준선:** 쓸 수 있는 모듈 버전은 `${CLAUDE_PLUGIN_ROOT}/tools/baseline.json`, 이미 확인한 사실은 `${CLAUDE_PLUGIN_ROOT}/docs/facts.md` 에 있다. 아래 "이미 확인된 사실"과 다르면 이 두 파일이 최신이다.

## 왜 필요한가

로컬에 설치된 `node_modules/@minecraft/server/index.d.ts` 같은 타입 정의 스냅샷이나,
검색엔진/문서 검색 스니펫만 보고 "이 API는 stable이다"라고 판단하면 틀리기 쉽다.
실제로 한 번은 검색 스니펫만 보고 `world.beforeEvents.chatSend`가 stable이라고 잘못 판단했다가,
전체 문서 페이지를 fetch해서 `::: moniker range="minecraft-bedrock-experimental"` 래퍼 안에
있는 걸 뒤늦게 발견하고 정정한 적이 있다. 아래 절차는 이런 실수를 막기 위한 것이다.

## 절차

### 1. 공식 문서를 검색이 아니라 반드시 "전체 페이지 fetch"로 확인

- `mcp__claude_ai_Microsoft_Learn__microsoft_docs_search`로 후보를 찾은 뒤,
  **반드시** `mcp__claude_ai_Microsoft_Learn__microsoft_docs_fetch`로 실제 클래스/이벤트 페이지
  전체를 가져온다 (예: `.../scriptapi/minecraft/server/worldbeforeevents?view=minecraft-bedrock-stable`).
- 이 도구가 없는 환경이면 `https://learn.microsoft.com/minecraft/creator/scriptapi/…?view=minecraft-bedrock-stable`
  페이지를 웹 가져오기 도구로 읽는다. 요약본에는 실험 표시가 빠질 수 있으니 그 표시가 있는지 콕 집어 확인한다.
- 검색 스니펫(최대 500 토큰 조각)만으로는 아래 마커를 놓친다. 반드시 전체 페이지에서 확인:
  - `::: moniker range="minecraft-bedrock-experimental"` 로 감싸져 있는가 → **베타/실험 전용**
  - `Caution: This property is still in pre-release...` 문구가 있는가 → 베타 신호
  - 위 두 가지가 전혀 없으면 진짜 stable로 간주해도 된다.

### 2. 체인지로그로 버전 교차검증

- `.../scriptapi/minecraft/server/changelog?view=minecraft-bedrock-stable` 에서 해당 기능이
  몇 버전에 추가됐는지 검색해서, 프로젝트의 manifest.json에 pin된 버전보다 이후에
  추가된 게 아닌지 확인한다.
- beforeEvents와 afterEvents에 같은 이름의 이벤트가 있어도 **추가된 시점이 다를 수 있다**
  (실제 사례: `afterEvents.chatSend`는 `beforeEvents.chatSend`보다 훨씬 늦게 추가됨).

### 3. 문서에 없는 플랫폼 특이사항(특히 Education Edition)은 반드시 실측

공식 문서는 Bedrock(리테일/프리뷰) 기준 실험 토글만 설명하고 Education Edition 차이는
다루지 않는다. Education Edition 관련 주장은 문서로 검증이 안 되므로, 더미 스크립트
비헤이비어 팩 2개(대조군 stable / 실험군 beta)를 만들어 실제 월드에 붙여서 A/B로
직접 실측하는 것 외엔 방법이 없다. 쓰는 패턴:

1. `stable-test` 팩: 검증하려는 API를 stable 버전으로 요청, 눈에 보이는 확인 수단
   (`world.sendMessage`, 액션바) 포함
2. `beta-test` 팩: 같은 API를 실제로 유효한 베타 버전 번호로 요청 (가짜 버전 말고
   실제 존재하는 번호를 써야 "버전이 틀려서 실패"와 "채널 자체가 막혀서 실패"를 구분 가능)
3. 두 팩 다 manifest 버전을 올려가며 게임 완전 재시작 후 재테스트 (스크립트/매니페스트
   캐싱 때문에 재입장만으로는 최신 코드가 안 먹힐 수 있음)

### 4. 검증 결과를 프로젝트에 기록

사용자 폴더의 `stevemaker/facts.md` 에 확인된 사실을 날짜·게임 버전과 함께 기록해서 다음에 같은 걸 또 검색/실측하지 않도록 한다.

## 일반 Bedrock(리테일) 기준 이미 확인된 사실 (2026-07-15, 공식 문서 전체 fetch로 확인)

- `world.beforeEvents.chatSend`와 `world.afterEvents.chatSend` 둘 다 각각의 클래스 문서 페이지에서
  `::: moniker range="minecraft-bedrock-experimental"` 래퍼 안에 있고 "This property is still in
  pre-release" 경고가 붙어 있다 → **stable 채널에 아예 존재하지 않음** (EDU만의 문제가 아니라
  일반 Bedrock에서도 stable 매니페스트로는 `undefined`가 되어 `.subscribe()` 호출 시 TypeError 발생).
  프로젝트 정책(Stable만 사용)상 이 두 이벤트는 **채택하지 않는다.**
- `world.beforeEvents.playerPlaceBlock`도 같은 실험 모니커 안에 있다 (before만 해당, after는 stable).
  블록 설치 감지가 필요하면 `world.afterEvents.playerPlaceBlock`(stable)을 검토한다.
- `world.beforeEvents.playerBreakBlock` / `world.afterEvents.playerBreakBlock`는 모니커가 없는 stable
  기능이다 — 문제없이 사용 가능.

## Education Edition 관련 이미 확인된 사실 (재검증 없이 신뢰 가능, 단 게임 버전이 바뀌면 재확인 권장)

- Education Edition 월드 설정에는 "베타 API" 실험 토글 자체가 UI에 없다 (실측 확인).
- 실제로 유효한 베타 버전 번호(`2.9.0-beta`)를 요청해도 로드되지 않는다 → EDU는 베타
  API 채널을 구조적으로 차단하는 것으로 추정됨 (stable 버전만 사용 가능).
- `world.beforeEvents.chatSend` / `world.afterEvents.chatSend`는 공식 문서상
  `minecraft-bedrock-experimental` 모니커로 감싸진 실험 전용 기능 → EDU에서 못 쓴다.
  채팅 명령 트리거가 필요하면 `/scriptevent` 를 쓴다.
- (모듈 1.x 일 때. 2.x 에서는 `world.afterEvents.worldLoad` 안에서 초기화한다)
  스크립트 로드 직후(`system.run`, 1틱 뒤) 바로 `world.getDimension()`이나
  `dimension.runCommand()`를 호출하면 월드가 아직 준비 안 돼 조용히 실패할 수 있다.
  `system.runTimeout(fn, 20)` 정도로 늦추고, **모든 API 호출을 try/catch 안에** 넣어서
  실패 시 `world.sendMessage`로 에러가 보이게 만든다 (Education Edition은 콘텐츠 로그/콘솔에
  접근할 방법이 마땅치 않아, 에러를 in-game 채팅 메시지로 노출하는 게 사실상 유일한
  디버깅 수단이다).
- `@minecraft/server-admin`, `@minecraft/server-gametest` 등은 stable 채널이 아예 없을
  가능성이 높은 모듈이다 (베타 전용).
- **문서에서 stable 이고 모듈이 불러와져도 에듀에서 안 되는 것이 있다.** `@minecraft/server-ui`
  2.1.0 의 DDUI(`CustomForm`, `MessageBox`)는 에듀 1.26.34 에서 클래스는 있지만 창이 뜨지 않고
  `show()` 가 끝나지 않는다(오류도 없다. 베드락 1.26.71 에서는 뜬다. 2026-12-28 실측).
  에듀에서는 `ActionFormData`·`ModalFormData`·`MessageFormData` 를 쓴다. 화면에 무엇을 띄우는
  API 는 "불러와진다"에서 멈추지 말고 실제로 보이는지까지 실측한다.
- 게임은 매니페스트에 적은 모듈 버전을 같은 주 버전에서 자기가 가진 가장 높은 것으로 올려서
  불러온다(에듀 1.26.34: `server` 2.8.0, `server-ui` 2.1.0). 적은 버전보다 새 API 가 있다고 해서
  그 버전이 "지원 대상"이라는 뜻은 아니다. 어디까지 올라갔는지는 콘텐츠 로그의
  `promoted [@minecraft/server] from [2.4.0] to [2.8.0]` 줄로 안다
  (`LocalState/logs/ContentLog*.txt`, `options.txt` 의 `content_log_file:1`).

## 사용할 도구

- `mcp__claude_ai_Microsoft_Learn__microsoft_docs_search` — 후보 페이지 찾기
- `mcp__claude_ai_Microsoft_Learn__microsoft_docs_fetch` — **필수**, 전체 페이지로 moniker 확인
- Grep — 로컬 `.d.ts`나 기존 스크립트에서 사용 패턴 확인 (단, 이것만으로 결론 내리지 않기)
