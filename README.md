# stevemaker

마인크래프트 **에듀케이션 에디션과 베드락 에디션에서 함께 돌아가는 애드온**을 만드는 [Claude Code](https://claude.com/claude-code) 플러그인입니다. 작업 중인 월드 폴더를 열고 "이 월드에 안내 NPC를 넣어 줘"처럼 말하면, 그 월드에 적용된 팩을 찾아 고치고 검사합니다. Claude 없이 명령줄 도구로만 써도 됩니다.

**[사용법 안내 페이지](https://ssakspirit.github.io/stevemaker/)**

> 이제 막 시작한 프로젝트입니다. 새 팩을 만들어 에듀 월드에 적용하고 게임 안에서 동작하는 것까지 확인했습니다. 베드락에서는 작은 시험 팩만 불러와 보았고, `.mcworld` 가져오기는 아직입니다. 자세한 것은 [아직 확인하지 않은 것](#아직-확인하지-않은-것)을 보세요.

## 무엇을 해 주나

- **월드를 알아봅니다.** 월드 폴더에서 월드 이름과 적용된 팩을 읽고, 팩의 실제 파일이 어디 있는지 찾습니다. 같은 팩이 여러 벌이고 내용이 다르면 알려 줍니다.
- **개발 팩 폴더에서 바로 작업합니다.** 게임이 정한 `development_behavior_packs`와 `development_resource_packs`의 팩을 그 자리에서 고칩니다. 따로 내보낼 필요가 없습니다.
- **게임에 넣기 전에 검사합니다.** 에듀에서 안 돌아가는 베타 API, 없는 함수나 대화 장면을 부르는 명령, JSON 문법 오류, TypeScript 타입 오류를 찾습니다.
- **새 팩을 만들어 월드에 적용합니다.** 매니페스트와 UUID, 오류를 채팅으로 보여 주는 스크립트, 확인용 함수가 들어 있습니다.
- **보관하고 나눠 줍니다.** 팩 백업, 베드락 쪽으로 복사, `.mcaddon`과 `.mcworld` 만들기를 합니다.

## 원칙

- **Script API는 stable만 씁니다.** 에듀는 베타 API 실험 토글이 없어 `-beta` 버전을 불러오지 못합니다.
- **에듀가 기준선입니다.** `@minecraft/server` 버전은 에듀에서 실제로 불러와지는 것을 확인한 값(지금은 `@minecraft/server` 2.8.0, `@minecraft/server-ui` 2.0.0)까지만 씁니다. 값은 [tools/baseline.json](tools/baseline.json)에 있습니다.
- **채팅 명령 대신 `/scriptevent`.** `chatSend` 이벤트는 stable에 없으므로 `/scriptevent <이름공간>:<이름>`으로 스크립트를 부릅니다.

## 필요한 것

- Windows (게임 폴더를 찾는 방식이 Windows 기준입니다)
- Python 3.9 이상 (3.13에서 확인)
- [Node.js](https://nodejs.org) (24에서 확인). TypeScript로 쓴 스크립트를 검사하고 변환하는 데 씁니다
- 마인크래프트 에듀케이션 에디션이나 베드락 에디션 가운데 하나 이상

## 설치

Claude Code(터미널, VS Code, Claude 데스크톱의 Code 탭)에서 실행합니다.

```
/plugin marketplace add ssakspirit/stevemaker
/plugin install stevemaker@stevemaker
```

설치 중 `EPERM: operation not permitted`가 나오면 같은 명령을 두세 번 다시 실행합니다. 그래도 안 되면 터미널에서 저장소를 직접 받아 등록합니다. 이때 받은 폴더는 지우지 말고, 새 버전은 그 폴더에서 `git pull`로 받습니다.

```
git clone https://github.com/ssakspirit/stevemaker.git stevemaker-plugin
claude plugin marketplace add ./stevemaker-plugin
claude plugin install stevemaker@stevemaker
```

새 버전은 자동으로 받지 않습니다. 터미널에서 아래처럼 받거나, `/plugin`의 Marketplaces에서 자동 업데이트를 켭니다.

```
claude plugin marketplace update stevemaker
claude plugin update stevemaker@stevemaker
```

claude.ai 채팅과 데스크톱 Chat 탭에서는 기획과 파일 초안까지만 됩니다. Cowork에서 되는지는 확인하지 않았습니다.

## 쓰는 법

1. 작업할 월드 폴더(`com.mojang/minecraftWorlds/<폴더>`)를 Claude Code로 엽니다. 어느 폴더인지 모르면 아무 데서나 "내 월드 목록 보여 줘"라고 합니다.
2. 하고 싶은 것을 말합니다. 스킬을 직접 부르려면 `/stevemaker:stevemaker`를 씁니다.
3. 월드에 팩을 적용하거나 `.mcworld`로 묶을 때는 게임에서 그 월드를 닫습니다.

### 파일은 어디에 있나

| 무엇 | 위치 |
|---|---|
| 팩 원본 | 에듀의 `development_behavior_packs`, `development_resource_packs` (에듀가 없으면 베드락) |
| 베드락용 복사본 | 베드락의 같은 폴더. `sync`가 복사합니다 |
| 백업, 배포 파일 | 사용자 폴더의 `stevemaker/backups/`, `stevemaker/dist/` |

에듀 스토어 판은 앱을 제거하면 개발 팩 폴더도 지워질 수 있습니다. 중요한 팩은 `backup`으로 보관하거나 git으로 관리하세요.

## 명령

Claude 없이 쓰려면 저장소를 받아 `python tools/sm.py setup`을 한 번 실행합니다. 그다음 월드 폴더에서 `python <저장소>/tools/sm.py …`로 부르거나, `--world "월드 이름"`을 명령 앞에 붙입니다.

| 명령 | 하는 일 |
|---|---|
| `sm.py world` | 이 월드의 이름, 적용된 팩과 위치. 월드 폴더가 아니면 월드 목록 |
| `sm.py new <id> --title "제목"` | 개발 팩 폴더에 새 팩 만들기. `--story` 를 붙이면 대화창·목표 표시·길 안내·컷신·교사 메뉴·낱말 벽·문제판·빈 틀 채우기·모둠 대결·로봇 가르치기·모둠 터·그림 카드 창·배경 소리가 든 견본으로 시작 |
| `sm.py check [팩]` | 검증과 타입 검사만 합니다. 아무것도 고치지 않습니다 |
| `sm.py build [팩]` | 검사하고 `.ts`에서 게임이 읽는 `.js` 만들기 |
| `sm.py apply <팩>` | 이 월드에 팩 적용. 이전 적용 목록은 백업 폴더에 남깁니다 |
| `sm.py backup [팩]` | 팩을 zip으로 보관 |
| `sm.py sync <팩>` | 다른 에디션의 개발 팩 폴더로 복사 |
| `sm.py pack <팩>` | `.mcaddon` 만들기 |
| `sm.py mcworld` | 적용된 팩까지 넣은 `.mcworld` 만들기 |
| `sm.py doctor`, `sm.py setup` | 설치 상태 확인, TypeScript 받기 |

`[팩]`은 폴더 이름이나 앞부분입니다(`바다 BP`면 `바다`). 빼면 이 월드에 적용된 개발 팩 모두를 다룹니다.

도구는 월드가 열려 있으면 월드를 고치지 않습니다. 직접 쓴 `.js`나 베드락 쪽에서 따로 고친 팩도 덮어쓰지 않습니다.

## 스크립트

새 팩의 스크립트는 TypeScript입니다. `scripts/`의 `.ts`를 고치고 `build` 하면 같은 자리에 게임이 읽는 `.js`가 생깁니다. `.js`는 직접 고치지 않습니다. 나눠 줄 때 `.ts`는 빠집니다. JavaScript로 만든 기존 팩은 그대로 쓰면 됩니다.

- 다른 파일을 불러올 때는 `import { report } from "./core.js"`처럼 `.js`로 적습니다.
- 브라우저나 Node의 타입은 넣지 않았습니다. 게임에 없는 `setTimeout`, `fetch` 같은 것을 쓰면 오류로 잡힙니다.

API 설명서는 마이크로소프트의 [Script API Reference](https://learn.microsoft.com/minecraft/creator/scriptapi/?view=minecraft-bedrock-stable)와 [Scripting V2 Overview](https://learn.microsoft.com/minecraft/creator/documents/scripting/v2-overview?view=minecraft-bedrock-stable)입니다.

## 검증기가 보는 것

| 단계 | 내용 | 결과 |
|---|---|---|
| 오류 | JSON 문법, UUID, 베타 버전과 베타 전용 API, 2.x에서 없어진 API, 없는 함수·대화 장면·스크립트 파일을 가리키는 참조, 매니페스트에 선언하지 않은 모듈 import | 빌드와 배포를 멈춥니다 |
| 경고 | NPC 대화창에서 안 읽히는 색(§a §b §d §e §f §6 §7), 이모지, 에듀에서 확인하지 않은 모듈·버전, mcfunction의 `/`, 없는 텍스처·구조물 | 알리고 통과합니다 |
| 참고 | 베드락 공식 명령 목록에 없는 명령 (에듀 전용이거나 오타) | 알리기만 합니다 |

타입 검사는 검증기와 따로 돌고, 타입 오류가 하나라도 있으면 마찬가지로 빌드와 배포를 멈춥니다.

규칙에 쓰는 값(모듈 버전, 베타 전용 API, 금지 색, 명령 목록)은 모두 [tools/baseline.json](tools/baseline.json)에 있어 코드를 고치지 않고 바꿀 수 있습니다.

## 고친 것이 게임에 안 보일 때

1. `sm.py world`로 다른 사본이 있는지 봅니다. 월드 안에 옛 팩이 들어 있을 수 있습니다.
2. `sm.py check`로 `build` 하지 않은 스크립트가 있는지 봅니다.
3. 게임 안에서 `/scriptevent <이름공간>:diag`로 빌드 시각을 봅니다(뼈대로 만든 팩). 다르면 게임을 완전히 껐다 켭니다.

## 아직 확인하지 않은 것

- 이야기 견본 전체(`new --story`)가 베드락에서 돌아가는지. 작은 시험 팩은 `sync`로 복사해 불러와지는 것을 확인했습니다
- `mcworld`로 묶은 파일을 게임에서 가져올 수 있는지
- 1.26.34보다 낮은 에듀에서 새로 만든 팩이 불러와지는지
- 에듀 전용 기능(`/ability`, `/codebuilder`, 에이전트 등)을 쓴 팩이 베드락에서 어떻게 되는지

확인한 사실과 그 근거는 [docs/facts.md](docs/facts.md)에 모읍니다.

## 도구를 고치는 사람에게

이 저장소가 플러그인 원본이자 배포처입니다. 규칙은 [CLAUDE.md](CLAUDE.md)에 있습니다. 고치면서 바로 써 보려면 저장소를 받은 폴더를 배포처로 등록합니다. 이렇게 하면 복사본이 아니라 그 폴더를 직접 읽습니다.

```
/plugin marketplace add C:\dev\stevemaker
/plugin install stevemaker@stevemaker
```
