# stevemaker

마인크래프트 **에듀케이션·베드락 공통** 애드온(월드)을 만드는 Claude Code 플러그인의 원본이자 배포처(마켓플레이스). 빌드·배포는 [Regolith](https://regolith-docs.readthedocs.io/en/1.9.0/) 1.9.0 이 하고, 그 위에 검증기와 뼈대 생성기를 얹었다.

## 플러그인으로서

- 이 파일은 플러그인을 설치한 사람에게 **전달되지 않는다**. 월드를 만들 때 지킬 규칙은 [skills/stevemaker/SKILL.md](skills/stevemaker/SKILL.md) 에도 있어야 한다. 여기 규칙을 바꾸면 함께 바꾼다.
- 도구는 설치된 폴더(PC·버전마다 다름)에서 돌고, 월드는 사용자의 작업 폴더에 있다. **도구 옆에 쓰지 않는다**: 월드·dist 는 `WORKSPACE`, node_modules 는 `--data`.
- 월드의 `config.json` 은 필터를 `../../.stevemaker/*.py` 로 부른다. sm.py 가 실행할 때마다 지금 도구를 가리키게 새로 쓰는 연결 파일이다. `../../tools/` 로 되돌리지 않는다.
- `${CLAUDE_PLUGIN_ROOT}`·`${CLAUDE_PLUGIN_DATA}` 는 스킬 본문에서만 치환되고 Bash 명령의 환경 변수로는 오지 않는다.
- 맨 위에 `bin/` 폴더를 만들지 않는다. 그러면 claude.ai 와 Cowork 에서 설치되지 않는다.
- plugin.json 에 `version` 을 적지 않는다. 적으면 그 값을 올릴 때까지 사용자가 새 커밋을 받지 못한다.
- 플러그인 파일을 고친 뒤 `claude plugin validate .` 를 돌린다.

## 지켜야 할 것

- **원본은 `worlds/<id>/packs/` 다.** 게임의 `development_*_packs` 폴더는 매번 덮어쓰는 결과물이므로 거기서 고치지 않는다.
- **Script API 는 stable 만.** `-beta` 버전, 베타 API 실험 토글에 기대는 기능은 쓰지 않는다. 에듀는 베타 채널이 막혀 있다.
- **에듀가 기준선이다.** `@minecraft/server` 버전은 [tools/baseline.json](tools/baseline.json) 의 실측 값까지만 쓴다. 올리려면 에듀에서 실측하고 [docs/facts.md](docs/facts.md) 에 근거를 적은 뒤 baseline 을 고친다.
- **스크립트는 TypeScript 로 쓴다.** 원본은 `packs/BP/scripts/*.ts`, 불러올 때 이름은 `"./파일.js"`, manifest 의 entry 는 `scripts/main.js` 그대로. 타입 정의 버전([package.json](package.json))은 기준선과 같게 두고, 기준선을 올릴 때 함께 올린 뒤 `npm install` 한다(package-lock.json 도 커밋한다. `setup` 이 그것으로 설치한다). `any` 나 `@ts-ignore` 로 타입 오류를 덮지 않는다 — 그 버전에 없는 API 라는 뜻일 수 있다.
- 새 Script API 를 쓸 때는 `minecraft-scriptapi-verify` 스킬 절차(공식 문서 전체 페이지로 stable 확인)를 따른다.
- 게임에서 실측해 알게 된 것은 [docs/facts.md](docs/facts.md) 에 날짜·버전과 함께 적는다. 규칙으로 만들 수 있으면 검증기에 넣는다.
- 게임 안 동작은 여기서 확인할 수 없다. 파일까지만 검증하고, 게임 안 확인이 남았으면 그렇게 말한다.

## 명령

저장소 루트에서 실행한다.

| 명령 | 하는 일 |
|---|---|
| `python tools/sm.py setup` | TypeScript 와 타입 정의 받기(없거나 버전이 다를 때) |
| `python tools/sm.py doctor` | Regolith·TypeScript·게임 폴더·기준선 확인 |
| `python tools/sm.py new <id> --title "제목"` | `worlds/<id>` 뼈대 생성(UUID 새로 발급) |
| `python tools/sm.py check <id>` | 검증과 타입 검사만. 게임 폴더는 건드리지 않음 |
| `python tools/sm.py check --bp <폴더> [--rp <폴더>]` | `worlds/` 밖의 팩 검증 |
| `python tools/sm.py run <id> [프로필]` | 검증 → 타입 검사·컴파일 → 빌드 표시 → 게임 개발 팩 폴더로 내보내기 |
| `python tools/sm.py watch <id>` | 파일이 바뀔 때마다 run |
| `python tools/sm.py pack <id>` | `dist/<id>-<버전>.mcaddon` |
| `python tools/sm.py import <id> --bp <폴더> [--rp <폴더>]` | 기존 팩을 `worlds/` 로 복사해 가져오기 |

프로필은 `default`(설치된 에디션 모두), `edu`, `bedrock`, `pack`. 특정 월드 안으로 넣으려면 그 월드의 `config.json` 에 Regolith `world` 대상을 추가한다.

## 구조

```
.claude-plugin/      plugin.json(플러그인), marketplace.json(배포처)
skills/              stevemaker(작업 절차), minecraft-scriptapi-verify(Script API 확인 절차)
tools/sm.py          명령줄 도구
tools/validate.py    검증기(Regolith 필터이자 sm.py check 의 본체)
tools/tsbuild.py     TypeScript 타입 검사·컴파일(Regolith 필터이자 sm.py check 의 일부). .ts 가 없는 팩에서는 아무 일도 안 함
tools/types/         게임이 주는 전역(console) 선언. DOM·Node 타입은 넣지 않는다
tools/stamp.py       스크립트의 __SM_BUILD__ 를 '버전 · 빌드 시각' 으로 바꾸는 필터
tools/baseline.json  기준선: 스크립트 모듈 버전, 베타 전용 API, 대화창 금지 색, 베드락 명령 목록
templates/world/     새 월드 뼈대(__ID__ __NS__ __TITLE__ 등이 채워진다)
worlds/<id>/         월드 하나 = Regolith 프로젝트 하나(config.json, packs/BP, packs/RP, packs/data)
docs/facts.md        실측·확인 기록
package.json         typescript, @minecraft/* 타입 정의 버전(기준선과 같게)
tsconfig.json        TypeScript 설정(편집기와 빌드 공용)
```

## 검증기

- **오류**는 내보내기를 멈춘다: JSON 문법, UUID, 베타 버전·베타 전용 API, 2.x 에서 없어진 API, 없는 함수·대화 장면·스크립트 파일 참조, 선언 안 한 모듈 import.
- **경고**는 통과한다: 대화창에서 안 보이는 색(§a §b §d §e §f §6 §7), 이모지, 에듀 미실측 모듈·버전, mcfunction 의 `/`, 없는 텍스처·구조물.
- **참고**: 베드락 공식 명령 목록에 없는 명령(에듀 전용이거나 오타).
- **타입 오류**(tsbuild.py)도 내보내기를 멈춘다. 검증기는 `.ts` 원본을 직접 읽으므로 베타 전용 API·없는 파일 import 는 컴파일 전에 잡힌다.
- 검사를 추가할 때는 [tools/validate.py](tools/validate.py) 에 `check_*` 함수를 넣고, 규칙의 값은 baseline.json 에 둔다. 기존 팩 여러 개에 돌려 오탐이 없는지 본다(`check --bp`).

## 알아 둘 것

- 에듀 `com.mojang` 위치는 PC 마다 다르다(스토어 판은 `AppData\Local\Packages\...`). `sm.py` 가 찾아서 `worlds/<id>/.env` 에 적는다. 이 파일은 git 에 넣지 않는다.
- Regolith 는 자기가 만들지 않은 파일이 든 폴더를 덮어쓰지 않고 멈춘다. 기존에 손으로 만든 팩을 가져왔다면 게임 폴더의 옛 폴더를 직접 치운 뒤 run 한다.
- 스크립트·매니페스트는 게임이 붙들고 있을 수 있다. 바꾼 것이 안 먹으면 게임 안에서 `/scriptevent <이름공간>:diag` 로 빌드 시각을 확인하고, 다르면 게임을 완전히 껐다 켠다.
