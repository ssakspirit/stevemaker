# 이야기가 있는 월드: 대화창·목표·길 안내·연출

NPC 대화, 퀴즈, 단계 진행, 길 안내, 주목 효과, 컷신, 교사 메뉴, 여러 결과 비교, 배경 소리를 만들 때 읽는다. 모두 에듀 1.26.34, 실험 기능 없이 게임에서 확인한 방식이다. 돌아가는 견본이 `${CLAUDE_PLUGIN_ROOT}/templates/story` 에 있다. 새로 지어내지 말고 견본에서 출발한다.

- **새 팩**: `sm.py new <id> --title "제목" --ns <이름공간> --story`. 섬 퀴즈와 갯벌 이야기가 든 채로 만들어진다. 대사와 단계를 이번 수업 내용으로 바꾸고, 쓰지 않는 부분(갯벌이면 `tidal.ts`·`keeper` 파일과 `quest.ts`·`teacher.ts` 에서 그것을 부르는 곳)은 지운다.
- **있던 팩**: 아래 표에서 필요한 파일만 옮기고 파일 이름과 내용의 `__NS__` 를 그 팩의 이름공간으로, `__TITLE__` 을 제목으로 바꾼다. `ui/`, `materials/entity.material`, `scripts/core.ts` 가 이미 있으면 덮어쓰지 말고 합친다. 스크립트 견본은 `core.ts` 의 `asPlayer` 와 `ev.initiator` 를 쓴다(`templates/pack` 의 것). 교사 메뉴를 옮기면 매니페스트 `dependencies` 에 `@minecraft/server-ui` 2.0.0 도 넣는다.

## 무엇이 어디에 있나

| 하고 싶은 것 | 파일 |
|---|---|
| 화면 아래 대화창. 버튼을 누르면 창은 그대로, 글만 바뀜 | BP `scripts/dialogue.ts` `hud.ts`, `dialogue/*.dialogue.json` · RP `ui/npc_interact_screen.json` `ui/hud_screen.json`, `textures/ui/` |
| 대화 중 핫바·컨트롤 팁 숨기기 | `hud.ts` · RP `ui/hud_screen.json` |
| 학생마다 따로 저장되는 단계 | `progress.ts` |
| 화면 아래 목표 글("찾기 1 / 3") | `quest.ts` 의 `goalText` |
| 바닥에 흐르는 빛, 머리 위 `!`, 노란 테두리 | `guide.ts`, `quest.ts` 의 `goalTarget` · RP `particles/` `materials/` `render_controllers/` `models/` |
| 다가가면 저절로 열리는 설명 | `signs.ts` |
| 찍어 둔 길을 따라 안내하기 | `roads.ts` 의 `route`(길이 없으면 직선), `guide.ts` |
| 말할 때 얼굴 비추기, 장소를 차례로 보여 주는 컷신 | `camera.ts` 의 `shoot`·`play`, `dialogue.ts` 의 `closeUp`, `haneul.ts` 의 `tour` |
| 교사용 현황판(누가 어디까지, 다음 단계로 보내기, 부르기) | `teacher.ts`, `progress.ts` 의 `nextStage`·`minutesAtStage` |
| 여러 결과를 모두 본 뒤 자기 생각 정하기 | `tidal.ts`, `dialogue/keeper.dialogue.json` |
| 구역마다 배경 소리 | `sounds.ts` · RP `sounds/` |
| 직접 만든 모형(표지판)과 그림 | BP `entities/sign.json` · RP `entity/sign.entity.json` `models/entity/__NS___sign.geo.json` |

## 이야기를 바꾸는 법

1. **대사**는 `dialogue/<대화 이름>.dialogue.json`. 장면 이름은 `<대화 이름>.<장면>`. 버튼 명령은 `/scriptevent <ns>:talk <대화 이름>.<다음 장면>`, 대화를 마치는 버튼은 `/scriptevent <ns>:talk end`. 모든 장면의 `on_close_commands` 에 `/scriptevent <ns>:closed <자기 장면 이름>` 을 넣는다(없으면 X 로 닫았을 때 핫바가 돌아오지 않는다).
2. **시작 장면과 장면이 열릴 때 할 일**(소리, 보상, 단계 넘기기)은 NPC 의 `.ts` 에서 `dialogue({ name, npc, start, enter })` 로 적는다. 버튼이 조건에 따라 다른 장면을 열거나 대화를 마치고 다른 일을 하려면 `links`, 장면마다 카메라를 두려면 `shot` 을 더한다.
3. **단계**를 늘리면 `progress.ts` 의 `STAGES` 에 넣는다. 타입 검사가 목표 글과 안내 대상이 빠진 곳을 알려 준다.
4. 장면 이름이 JSON 과 `.ts` 에서 어긋나는 것은 타입 검사가 잡지 못한다. 고친 뒤 직접 대조한다.

## 견본의 게임 안 명령

`/scriptevent <ns>:<이름>` 으로 부른다. 운영자 권한이 있는 사람만 칠 수 있어 학생은 쓰지 못한다.

| 이름 | 하는 일 |
|---|---|
| `spawn` / `tidal` | 하늘이와 섬 표지판 / 갯벌 모형과 지킴이를 보는 방향 앞에 세운다. 넓고 평평한 곳에서 친다 |
| `sign jeju` | 표지판 하나를 서 있는 자리로 옮긴다 |
| `teacher` | 교사 메뉴: 학생 현황, 부르기, 길 찍기, 배경 소리 놓기 |
| `reset` / `remove` | 내 진행 지우기 / 세운 것을 모두 치우고 모형 자리의 땅을 되돌리기 |

퀴즈는 오답마다 다른 장면을 두고 **왜 아닌지**를 알려 준 뒤 다시 풀게 한다. "틀렸습니다" 하나로 묶지 않는다. 교과 내용은 사용자에게 검토를 부탁한다.

## 겪은 함정

- **`ActionFormData` 로 대화를 이어 가지 않는다.** 버튼마다 창이 닫혔다 열려 그 틈에 핫바가 비친다. NPC 창에 `/dialogue open` 으로 다음 장면을 보낸다.
- **대화할 엔티티에는 `"minecraft:npc": {"npc_data": {}}`** 가 있어야 한다. 그러면 눌렀을 때 게임이 NPC 창을 열려고 하므로 `world.beforeEvents.playerInteractWithEntity` 에서 막고 우리 장면을 연다. 플레이어에게 이 컴포넌트를 붙이는 방식은 혼자 하는 월드용이다.
- **NPC 기능이 붙은 엔티티의 이름은 "NPC" 로 보일 수 있다.** `quest.ts` 의 `fixNames` 가 다시 붙인다. 새 NPC 를 더하면 `nameOf` 와 `fixNames` 의 목록에 넣는다.
- **대사는 미리 적어 둔 글이다.** 플레이어 이름처럼 그때그때 바뀌는 글은 넣지 못했다. 필요하면 채팅이나 목표 글로 보인다.
- **`setHudVisibility` 로 다 숨겨도 에듀의 왼쪽 아래 컨트롤 팁은 남는다.** `ui/hud_screen.json` 의 `left_helpers_edu` 를 함께 넣는다.
- **숨긴 화면 표시는 되돌릴 것을 플레이어에게 적어 둔다.** 대화 도중에 나가도 다시 들어올 때 복구된다.
- **테두리는 재질 두 개가 짝이다.** 몸 재질이 그린 자리에 표시를 남기고(`StencilWrite`), 테두리는 표시가 없는 곳에만 그린다(`NotEqual`). 하나라도 빠지면 코와 턱 안쪽에도 선이 생긴다. 모형을 바꾸면 같은 모형을 `inflate` 로 부풀린 테두리 모형도 만든다.
- **`ui/npc_interact_screen.json` 은 그 월드의 모든 NPC 창을 바꾼다.** 같은 `ui/` 파일을 고치는 팩을 둘 넣으면 어긋날 수 있다.
- **카메라와 조작 잠금은 반드시 되돌린다.** `camera.ts` 의 `play` 는 `finally` 에서 풀고, 도중에 나간 사람은 플레이어에 적어 둔 표시를 보고 다시 들어올 때 푼다. `setCamera` 나 `inputPermissions` 를 따로 부르지 말고 `shoot`·`play`·`release` 를 쓴다.
- **대화와 컷신이 겹치지 않게 한다.** 저절로 열리는 것(표지판, 목표 글)은 `isBusy` 를 먼저 본다. 대화에서 컷신으로 이어질 때는 `links` 에서 `play` 를 부르고 아무것도 돌려주지 않는다.
- **얼굴을 비추는 카메라는 플레이어와 NPC 를 잇는 선에서 비켜 세운다.** 안 그러면 플레이어 몸에 가린다. 대화창이 아래를 가리므로 보여 줄 것보다 조금 낮은 곳을 바라보게 한다.
- **명령을 치고 바로 `form.show` 를 하면 채팅창 때문에 `UserBusy` 로 취소된다.** `teacher.ts` 의 `menu` 처럼 잠깐 기다렸다가 다시 연다.
- **땅을 바꾸기 전에 저장한다.** `structureManager.createFromWorld` 로 원래 모습을 담고, 치울 때 `place` 로 되돌린다. 한 번에 64×384×64 칸까지다. 다시 세울 때는 먼저 되돌린 뒤 세워야 모형이 원래 땅으로 저장되지 않는다.
- **배경 소리는 멈추는 대신 옅어지게 만든다.** stable 에는 한 사람의 소리를 끄는 함수가 없다. 9초짜리 소리의 앞뒤 2초를 옅게 하고 7초마다 겹쳐 틀면 이어져 들리고, 구역을 나가면 저절로 사라진다.
- 대화창 배경이 어두우므로 이 창에서는 밝은 글자색을 쓴다. 검증기의 색 경고와 SKILL.md 의 색 규칙은 게임 기본 창(밝은 배경) 기준이다.
- `ui/`·`materials/`·모형·그림·소리를 고쳤으면 게임을 완전히 껐다 켜게 한다. 스크립트와 대사만 고쳤으면 월드에 다시 들어가면 된다.

## 여럿이 쓰는 월드

진행은 월드가 아니라 **플레이어에게** 저장한다(`player.setDynamicProperty`). 학생이 함께 들어와도 섞이지 않는다. 테두리와 파티클도 `player.setPropertyOverrideForEntity`, `player.spawnParticle` 로 그 학생에게만 보인다.

블록은 모두에게 똑같이 보인다. 그래서 고른 결과를 마을에 바로 짓지 않고, 결과마다 작은 모형을 나란히 세워 두고 **카메라로 그 학생에게만** 보여 준다(`tidal.ts`). 마을 자체를 바꾸는 이야기라면 모둠별로 월드를 나눈다.

의견이 갈리는 문제는 정답을 두지 않는다. 결과마다 얻는 것과 잃는 것을 함께 말하고, 모두 본 뒤에 고르게 하고, 고른 뒤에는 반대쪽을 고른 친구와 까닭을 나누게 한다. 학급 전체가 무엇을 골랐는지는 교사 메뉴에 모인다.

## 모형 만들기

표지판·상자·푯말처럼 각진 것은 `.geo.json` 에 상자 몇 개를 적고 그림(PNG)을 코드로 찍어 만든다. 사람·동물은 게임에 있는 모형(`geometry.villager.v1.8` 등)을 쓰거나, 사용자가 블록벤치로 만든 파일을 연결한다.

## 소리 만들기

파도·바람은 잡음을 걸러 크기를 천천히 바꾸고, 새소리는 높낮이가 미끄러지는 짧은 음을 여러 개 놓아 계산으로 만든다(numpy). ffmpeg 로 한 채널 `.ogg` 로 바꿔 RP `sounds/<ns>/` 에 넣고 `sounds/sound_definitions.json` 에 `"is3D": false` 로 적는다. 견본의 두 소리가 이렇게 만든 것이다. 더 진짜 같은 소리가 필요하면 사용자가 쓸 권리가 있는 녹음 파일을 받는다.

## 더 해 볼 만한 것 (직접 만들어 보지 않음)

- 표지판마다 다른 그림: 엔티티 속성(int)으로 렌더 컨트롤러의 그림 배열을 고른다.
- 고른 결과에 맞는 건물을 마을에 놓기: `world.structureManager.place`.

다른 사람이 만든 월드에서는 **방식만 배우고 파일·그림·대사는 옮기지 않는다.**
