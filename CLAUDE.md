# stevemaker

마인크래프트 **에듀케이션·베드락 공통** 애드온을 만드는 Claude Code 플러그인의 원본이자 배포처(마켓플레이스).

사용자는 **작업 중인 월드 폴더**를 Claude Code 로 열고 플러그인을 부른다. 팩의 원본은 게임의 `development_behavior_packs`·`development_resource_packs` 에 있고, 월드에는 적용 목록만 있다. 이 저장소에는 월드나 팩을 두지 않는다.

## 플러그인으로서

- 이 파일은 플러그인을 설치한 사람에게 **전달되지 않는다**. 팩을 만들 때 지킬 규칙은 [skills/stevemaker/SKILL.md](skills/stevemaker/SKILL.md) 에 둔다.
- 도구는 설치된 폴더(PC·버전마다 다름)에서 돈다. **도구 옆이나 월드 폴더에 쓰지 않는다**: 백업·배포 파일은 `~/stevemaker`(`STEVEMAKER_HOME`), node_modules 는 `--data`.
- `${CLAUDE_PLUGIN_ROOT}`·`${CLAUDE_PLUGIN_DATA}` 는 스킬 본문에서만 치환되고 Bash 명령의 환경 변수로는 오지 않는다.
- 맨 위에 `bin/` 폴더를 만들지 않는다. 그러면 claude.ai 와 Cowork 에서 설치되지 않는다.
- plugin.json 에 `version` 을 적지 않는다. 적으면 그 값을 올릴 때까지 사용자가 새 커밋을 받지 못한다.

## 사용자 파일을 지키는 규칙

도구가 게임 폴더의 원본을 직접 다룬다. 아래는 테스트로 지킨다([tests/test_sm.py](tests/test_sm.py)).

- 월드를 고치거나 묶는 명령(`apply`, `mcworld`)은 월드가 열려 있으면 멈춘다. 에듀는 `db` 파일이 잠겼는지로 안다(실측). 베드락은 재 보지 않아서 게임이 켜져만 있어도 `--closed` 없이는 멈춘다.
- 첫 줄에 표시가 없는 `.js` 는 사람이 쓴 것이다. 덮어쓰지 않는다.
- 다른 에디션 쪽 팩이 마지막으로 복사한 것과 다르면 덮어쓰지 않는다(`--force` 는 백업한 뒤).
- `check`, `world`, `doctor` 는 아무것도 쓰지 않는다.

## 기준

- **Script API 는 stable 만.** `-beta` 버전, 베타 API 실험 토글에 기대는 기능은 쓰지 않는다. 에듀는 베타 채널이 막혀 있다.
- **에듀가 기준선이다.** `@minecraft/server` 버전은 [tools/baseline.json](tools/baseline.json) 의 실측 값까지만 쓴다. 올리려면 에듀에서 실측하고 [docs/facts.md](docs/facts.md) 에 근거를 적은 뒤 baseline 과 [package.json](package.json) 을 함께 올리고 `npm install` 한다(package-lock.json 도 커밋한다).
- 뼈대의 스크립트는 TypeScript 로 쓴다. `any` 나 `@ts-ignore` 로 타입 오류를 덮지 않는다.
- 새 Script API 를 쓸 때는 `minecraft-scriptapi-verify` 스킬 절차를 따른다.
- 게임에서 실측해 알게 된 것은 [docs/facts.md](docs/facts.md) 에 날짜·버전과 함께 적는다. 규칙으로 만들 수 있으면 검증기에 넣는다.
- 게임 안 동작은 여기서 확인할 수 없다. 게임 안 확인이 남았으면 그렇게 말한다.

## 구조

```
.claude-plugin/      plugin.json(플러그인), marketplace.json(배포처)
skills/              stevemaker(작업 절차, references/story.md 는 대화·연출, world.md 는 큰 월드 고치기·배포·대회 진행), minecraft-scriptapi-verify(Script API 확인 절차)
tools/sm.py          명령줄 도구
tools/game.py        게임 폴더에서 에디션·팩·월드 찾기(읽기만)
tools/validate.py    검증기
tools/tsbuild.py     TypeScript 타입 검사, .ts 옆에 .js 만들기
tools/types/         게임이 주는 전역(console) 선언. DOM·Node 타입은 넣지 않는다
tools/baseline.json  기준선: 스크립트 모듈 버전, 베타 전용 API, 에듀에서 안 되는 API, 대화창 금지 색, 베드락 명령 목록
templates/pack/      새 팩 뼈대(__ID__ __NS__ __TITLE__ 등이 채워진다)
templates/story/     뼈대 위에 겹치는 이야기 견본(sm.py new --story). 게임에서 확인한 것만 넣는다
tests/               가짜 게임 폴더에서 sm.py 를 실행하는 테스트
docs/facts.md        실측·확인 기록
docs/index.html      사용법 안내 페이지(GitHub Pages 가 docs/ 를 내보낸다). 명령·설치 방법이 바뀌면 README 와 함께 고친다
```

명령은 `python tools/sm.py --help` 에 있다.

## 고친 뒤

```
python -m unittest discover tests
claude plugin validate .
```

- 검증기 검사를 추가할 때는 [tools/validate.py](tools/validate.py) 에 `check_*` 함수를 넣고, 규칙의 값은 baseline.json 에 둔다. 실제 개발 팩 여러 개에 `check` 를 돌려 오탐이 없는지 본다(아무것도 고치지 않는다).
- **오류**는 build·sync·pack·mcworld 를 멈추고, **경고**와 **참고**는 알리기만 한다.
