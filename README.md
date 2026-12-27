# stevemaker

마인크래프트 **에듀케이션 에디션과 베드락 에디션에서 함께 돌아가는 애드온**을 만드는 [Claude Code](https://claude.com/claude-code) 플러그인입니다. 만들고 싶은 월드를 말로 설명하면 기획 정리 → 뼈대 → 작성 → 검사 → 게임에 넣기 순서로 진행합니다. Claude 없이 명령줄 도구로만 써도 됩니다. 빌드와 배포는 [Regolith](https://regolith-docs.readthedocs.io/en/1.9.0/)가 맡고, 그 위에 검증기와 새 월드 뼈대 생성기를 얹었습니다.

> 이제 막 시작한 프로젝트입니다. 내보낸 팩 파일이 두 에디션의 개발 팩 폴더에 들어가는 것까지 확인했고, 게임 안에서 불러와지는지는 아직 확인하지 않았습니다. 자세한 것은 [아직 확인하지 않은 것](#아직-확인하지-않은-것)을 보세요.

## 무엇을 해 주나

- **명령 한 번으로 두 에디션에 내보내기.** 팩을 고친 뒤 `run` 하면 에듀와 베드락의 개발 팩 폴더에 함께 들어갑니다.
- **내보내기 전에 검사.** 에듀에서 안 돌아가는 베타 API, 없는 함수나 대화 장면을 부르는 명령, JSON 문법 오류가 있으면 게임 폴더를 건드리지 않고 멈춥니다.
- **TypeScript 타입 검사.** 스크립트를 TypeScript로 쓰고, 기준선 버전의 타입 정의로 검사합니다. 그 버전에 없는 API나 이름 오타가 있으면 게임에 넣기 전에 멈춥니다.
- **새 월드 뼈대.** 매니페스트와 UUID, 오류를 채팅으로 보여 주는 스크립트(TypeScript), 확인용 함수가 들어 있는 팩을 만들어 줍니다.
- **빌드 표시.** 내보낼 때 스크립트에 "버전 · 빌드 시각"을 넣어, 게임이 최신 코드를 쓰고 있는지 게임 안에서 볼 수 있습니다.

## 원칙

- **Script API는 stable만 씁니다.** 에듀는 베타 API 실험 토글이 없어 `-beta` 버전을 불러오지 못합니다.
- **에듀가 기준선입니다.** `@minecraft/server` 버전은 에듀에서 실제로 불러와지는 것을 확인한 값(지금은 `@minecraft/server` 2.4.0, `@minecraft/server-ui` 2.0.0)까지만 씁니다. 값은 [tools/baseline.json](tools/baseline.json)에 있습니다.
- **채팅 명령 대신 `/scriptevent`.** `chatSend` 이벤트는 stable에 없으므로 `/scriptevent <이름공간>:<이름>`으로 스크립트를 부릅니다.

## 필요한 것

- Windows (게임 폴더를 찾는 방식이 Windows 기준입니다)
- Python 3 (3.13에서 확인)
- [Regolith](https://github.com/Bedrock-OSS/regolith) 1.9.0: `winget install Bedrock-OSS.regolith`
- [Node.js](https://nodejs.org) (24에서 확인). TypeScript로 쓴 스크립트를 검사하고 컴파일하는 데 씁니다
- 마인크래프트 에듀케이션 에디션이나 베드락 에디션 가운데 하나 이상

## 설치

Claude Code(터미널, VS Code, Claude 데스크톱의 Code 탭)에서 실행합니다.

```
/plugin marketplace add ssakspirit/stevemaker
/plugin install stevemaker@stevemaker
```

월드를 모아 둘 폴더를 Claude Code로 열고 "바다 생태를 배우는 월드 만들어 줘"처럼 말하면 됩니다. 스킬을 직접 부르려면 `/stevemaker:stevemaker`를 씁니다. 빠진 프로그램이 있으면 처음에 알려 줍니다.

새 버전은 자동으로 받지 않습니다. 터미널에서 아래처럼 받거나, `/plugin`의 Marketplaces에서 자동 업데이트를 켭니다.

```
claude plugin marketplace update stevemaker
claude plugin update stevemaker@stevemaker
```

### 쓸 수 있는 곳

| 곳 | 되는 일 |
|---|---|
| Claude Code 터미널, VS Code, 데스크톱 Code 탭(로컬) | 전부 |
| 데스크톱 Cowork | 확인하지 않았습니다 |
| claude.ai 채팅, 데스크톱 Chat 탭 | 기획과 파일 초안. 검사와 게임에 넣기는 안 됩니다 |

### 월드는 어디에 생기나

플러그인 폴더가 아니라 **지금 연 폴더**의 `worlds/<id>/`에 생깁니다. 플러그인을 업데이트하거나 지워도 월드는 그대로입니다. `.stevemaker/`는 월드와 도구를 이어 주는 폴더로, 명령을 실행할 때마다 다시 만들어지니 git에 넣지 않아도 됩니다.

## Claude 없이 명령줄로 쓰기

```
git clone https://github.com/ssakspirit/stevemaker.git
cd stevemaker
python tools/sm.py setup
python tools/sm.py doctor
```

`setup`은 TypeScript와 `@minecraft/server` 타입 정의를 받습니다. `doctor`는 Regolith, TypeScript, 두 에디션의 게임 폴더를 찾았는지 알려 줍니다. 에듀는 스토어 판과 설치 판의 폴더 위치가 다른데, 둘 다 찾습니다.

새 월드를 만들고 내보냅니다.

```
python tools/sm.py new myworld --title "나의 월드"
python tools/sm.py run myworld
```

게임에서 월드를 만들 때 행동 팩 `myworld BP`를 넣고, 다음 명령으로 확인합니다.

```
/function myworld/info
```

"함수 팩 동작 중"과 "스크립트 동작 중 — v0.1.0 · (빌드 시각)" 두 줄이 나오면 함수와 스크립트가 모두 불러와진 것입니다.

저장소에 든 [worlds/hello/](worlds/hello/)는 이 뼈대로 만든 예시입니다.

## 스크립트는 TypeScript로

스크립트 원본은 `packs/BP/scripts/`에 `.ts`로 씁니다. 내보낼 때 같은 이름의 `.js`로 컴파일되어 게임에 들어갑니다.

- 다른 파일을 불러올 때는 `import { report } from "./core.js"`처럼 `.js`로 적습니다.
- 매니페스트의 `entry`도 `scripts/main.js` 그대로 둡니다.
- 타입 정의 버전은 [package.json](package.json)에 고정되어 있고 기준선과 같습니다. 기준선을 올리면 함께 올립니다.
- 브라우저나 Node의 타입은 넣지 않았습니다. 게임에 없는 `setTimeout`, `fetch` 같은 것을 쓰면 오류로 잡힙니다.
- `.ts`가 없는 팩에서는 컴파일 단계가 아무 일도 하지 않습니다. JavaScript로만 쓴 팩도, `.ts`와 `.js`가 섞인 팩도 그대로 내보낼 수 있습니다.

API 자체의 설명서는 마이크로소프트의 [Script API Reference](https://learn.microsoft.com/minecraft/creator/scriptapi/?view=minecraft-bedrock-stable)와 [Scripting V2 Overview](https://learn.microsoft.com/minecraft/creator/documents/scripting/v2-overview?view=minecraft-bedrock-stable)입니다.

## 명령

저장소 루트에서 실행한 예입니다. 월드를 다른 폴더에 두려면 그 폴더에서 실행하거나 `python tools/sm.py --workspace <폴더> new …`처럼 정합니다.

| 명령 | 하는 일 |
|---|---|
| `python tools/sm.py doctor` | Regolith, TypeScript, 게임 폴더, 기준선 확인 |
| `python tools/sm.py setup` | TypeScript와 타입 정의 받기 |
| `python tools/sm.py new <id> --title "제목"` | `worlds/<id>` 뼈대 생성 (UUID 새로 발급) |
| `python tools/sm.py check <id>` | 검증과 타입 검사만 합니다. 게임 폴더는 건드리지 않습니다 |
| `python tools/sm.py check --bp <폴더> [--rp <폴더>]` | `worlds/` 밖에 있는 팩 검사 |
| `python tools/sm.py run <id> [프로필]` | 검증 → 타입 검사와 컴파일 → 빌드 표시 → 게임 개발 팩 폴더로 내보내기 |
| `python tools/sm.py watch <id> [프로필]` | 파일이 바뀔 때마다 `run` |
| `python tools/sm.py pack <id>` | `dist/<id>-<버전>.mcaddon` 만들기 |
| `python tools/sm.py import <id> --bp <폴더> [--rp <폴더>]` | 기존 팩을 `worlds/`로 복사해 가져오기 |

프로필은 `default`(설치된 에디션 모두), `edu`, `bedrock`, `pack`입니다. 프로필을 생략하면 이 PC에 설치된 에디션에 맞춰 고릅니다.

이미 만들어 둔 팩이 있다면 가져오지 않고 `check --bp`로 검사만 해 볼 수 있습니다.

## 검증기가 보는 것

| 단계 | 내용 | 결과 |
|---|---|---|
| 오류 | JSON 문법, UUID, 베타 버전과 베타 전용 API, 2.x에서 없어진 API, 없는 함수·대화 장면·스크립트 파일을 가리키는 참조, 매니페스트에 선언하지 않은 모듈 import | 내보내기를 멈춥니다 |
| 경고 | NPC 대화창에서 안 읽히는 색(§a §b §d §e §f §6 §7), 이모지, 에듀에서 확인하지 않은 모듈·버전, mcfunction의 `/`, 없는 텍스처·구조물 | 알리고 통과합니다 |
| 참고 | 베드락 공식 명령 목록에 없는 명령 (에듀 전용이거나 오타) | 알리기만 합니다 |

타입 검사는 검증기와 따로 돌고, 타입 오류가 하나라도 있으면 마찬가지로 내보내기를 멈춥니다.

규칙에 쓰는 값(모듈 버전, 베타 전용 API, 금지 색, 명령 목록)은 모두 [tools/baseline.json](tools/baseline.json)에 있어 코드를 고치지 않고 바꿀 수 있습니다.

## 폴더 구조

```
.claude-plugin/      플러그인과 배포처(마켓플레이스) 정보
skills/              작업 절차(stevemaker), Script API 확인 절차(minecraft-scriptapi-verify)
tools/sm.py          명령줄 도구
tools/validate.py    검증기 (Regolith 필터이자 check 명령의 본체)
tools/tsbuild.py     TypeScript 타입 검사와 컴파일 (Regolith 필터이자 check 명령의 일부)
tools/stamp.py       스크립트에 '버전 · 빌드 시각'을 넣는 필터
tools/baseline.json  기준선과 검증 규칙의 값
templates/world/     새 월드 뼈대
worlds/<id>/         월드 하나 = Regolith 프로젝트 하나 (저장소에 든 것은 예시 hello)
  config.json        Regolith 설정 (필터, 프로필, 내보낼 곳)
  packs/BP           행동 팩 원본
  packs/RP           리소스 팩 원본
docs/facts.md        게임에서 재 보거나 공식 문서로 확인한 사실 기록
package.json         TypeScript와 타입 정의 버전
tsconfig.json        TypeScript 설정 (편집기와 빌드가 함께 씀)
```

원본은 언제나 `worlds/<id>/packs/`입니다. 게임의 개발 팩 폴더는 내보낼 때마다 덮어쓰는 결과물이므로 거기서 고치지 않습니다.

## 알아 둘 것

- Regolith는 자기가 만들지 않은 파일이 든 폴더를 덮어쓰지 않고 멈춥니다. 게임 폴더에 같은 이름으로 손수 만든 팩이 있으면 그 폴더를 먼저 치우거나 이름을 바꿔야 합니다.
- 게임은 스크립트와 매니페스트를 붙들고 있을 수 있습니다. 고친 것이 반영되지 않으면 게임 안에서 `/scriptevent <이름공간>:diag`로 빌드 시각을 보고, 다르면 게임을 완전히 껐다 켭니다.
- 에듀 폴더 위치는 PC마다 달라서 `sm.py`가 찾아 `worlds/<id>/.env`에 적습니다. 이 파일은 git에 넣지 않습니다.

## 아직 확인하지 않은 것

- 내보낸 팩이 에듀와 베드락 게임 안에서 실제로 불러와지는지
- `@minecraft/server` 2.5.0 이상이 에듀에서 불러와지는지
- 에듀 전용 기능(`/ability`, `/codebuilder`, 에이전트 등)을 쓴 팩이 베드락에서 어떻게 되는지

확인한 사실과 그 근거(날짜, 버전, 방법)는 [docs/facts.md](docs/facts.md)에 모읍니다.

## 도구를 고치는 사람에게

이 저장소가 플러그인 원본이자 배포처입니다. 규칙은 [CLAUDE.md](CLAUDE.md)에 있습니다. 고치면서 바로 써 보려면 저장소를 로컬 배포처로 등록합니다. 이렇게 등록하면 복사본이 아니라 이 폴더를 직접 읽습니다.

```
/plugin marketplace add C:\dev\stevemaker
/plugin install stevemaker@stevemaker
```
