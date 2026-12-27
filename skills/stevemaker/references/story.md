# 이야기가 있는 월드: 대화창·목표·길 안내·연출

NPC 대화, 퀴즈, 단계 진행, 길 안내, 주목 효과를 만들 때 읽는다. 모두 에듀 1.26.34, 실험 기능 없이 게임에서 확인한 방식이다. 돌아가는 견본이 `${CLAUDE_PLUGIN_ROOT}/templates/story` 에 있다. 새로 지어내지 말고 견본에서 출발한다.

- **새 팩**: `sm.py new <id> --title "제목" --ns <이름공간> --story`. 섬 퀴즈 이야기가 든 채로 만들어진다. 대사와 단계를 이번 수업 내용으로 바꾼다.
- **있던 팩**: 아래 표에서 필요한 파일만 옮기고 파일 이름과 내용의 `__NS__` 를 그 팩의 이름공간으로, `__TITLE__` 을 제목으로 바꾼다. `ui/`, `materials/entity.material`, `scripts/core.ts` 가 이미 있으면 덮어쓰지 말고 합친다. 스크립트 견본은 `core.ts` 의 `asPlayer` 와 `ev.initiator` 를 쓴다(`templates/pack` 의 것).

## 무엇이 어디에 있나

| 하고 싶은 것 | 파일 |
|---|---|
| 화면 아래 대화창. 버튼을 누르면 창은 그대로, 글만 바뀜 | BP `scripts/dialogue.ts` `hud.ts`, `dialogue/*.dialogue.json` · RP `ui/npc_interact_screen.json` `ui/hud_screen.json`, `textures/ui/` |
| 대화 중 핫바·컨트롤 팁 숨기기 | `hud.ts` · RP `ui/hud_screen.json` |
| 학생마다 따로 저장되는 단계 | `progress.ts` |
| 화면 아래 목표 글("찾기 1 / 3") | `quest.ts` 의 `goalText` |
| 바닥에 흐르는 빛, 머리 위 `!`, 노란 테두리 | `guide.ts`, `quest.ts` 의 `goalTarget` · RP `particles/` `materials/` `render_controllers/` `models/` |
| 다가가면 저절로 열리는 설명 | `signs.ts` |
| 직접 만든 모형(표지판)과 그림 | BP `entities/sign.json` · RP `entity/sign.entity.json` `models/entity/__NS___sign.geo.json` |

## 이야기를 바꾸는 법

1. **대사**는 `dialogue/<대화 이름>.dialogue.json`. 장면 이름은 `<대화 이름>.<장면>`. 버튼 명령은 `/scriptevent <ns>:talk <대화 이름>.<다음 장면>`, 대화를 마치는 버튼은 `/scriptevent <ns>:talk end`. 모든 장면의 `on_close_commands` 에 `/scriptevent <ns>:closed <자기 장면 이름>` 을 넣는다(없으면 X 로 닫았을 때 핫바가 돌아오지 않는다).
2. **시작 장면과 장면이 열릴 때 할 일**(소리, 보상, 단계 넘기기)은 NPC 의 `.ts` 에서 `dialogue({ name, npc, start, enter })` 로 적는다.
3. **단계**를 늘리면 `progress.ts` 의 `STAGES` 에 넣는다. 타입 검사가 목표 글과 안내 대상이 빠진 곳을 알려 준다.
4. 장면 이름이 JSON 과 `.ts` 에서 어긋나는 것은 타입 검사가 잡지 못한다. 고친 뒤 직접 대조한다.

퀴즈는 오답마다 다른 장면을 두고 **왜 아닌지**를 알려 준 뒤 다시 풀게 한다. "틀렸습니다" 하나로 묶지 않는다. 교과 내용은 사용자에게 검토를 부탁한다.

## 겪은 함정

- **`ActionFormData` 로 대화를 이어 가지 않는다.** 버튼마다 창이 닫혔다 열려 그 틈에 핫바가 비친다. NPC 창에 `/dialogue open` 으로 다음 장면을 보낸다.
- **대화할 엔티티에는 `"minecraft:npc": {"npc_data": {}}`** 가 있어야 한다. 그러면 눌렀을 때 게임이 NPC 창을 열려고 하므로 `world.beforeEvents.playerInteractWithEntity` 에서 막고 우리 장면을 연다. 플레이어에게 이 컴포넌트를 붙이는 방식은 혼자 하는 월드용이다.
- **NPC 기능이 붙은 엔티티의 이름은 "NPC" 로 보일 수 있다.** `quest.ts` 의 `fixNames` 가 다시 붙인다(게임 확인 전).
- **대사는 미리 적어 둔 글이다.** 플레이어 이름처럼 그때그때 바뀌는 글은 넣지 못했다. 필요하면 채팅이나 목표 글로 보인다.
- **`setHudVisibility` 로 다 숨겨도 에듀의 왼쪽 아래 컨트롤 팁은 남는다.** `ui/hud_screen.json` 의 `left_helpers_edu` 를 함께 넣는다.
- **숨긴 화면 표시는 되돌릴 것을 플레이어에게 적어 둔다.** 대화 도중에 나가도 다시 들어올 때 복구된다.
- **테두리는 재질 두 개가 짝이다.** 몸 재질이 그린 자리에 표시를 남기고(`StencilWrite`), 테두리는 표시가 없는 곳에만 그린다(`NotEqual`). 하나라도 빠지면 코와 턱 안쪽에도 선이 생긴다. 모형을 바꾸면 같은 모형을 `inflate` 로 부풀린 테두리 모형도 만든다.
- **`ui/npc_interact_screen.json` 은 그 월드의 모든 NPC 창을 바꾼다.** 같은 `ui/` 파일을 고치는 팩을 둘 넣으면 어긋날 수 있다.
- 대화창 배경이 어두우므로 이 창에서는 밝은 글자색을 쓴다. 검증기의 색 경고와 SKILL.md 의 색 규칙은 게임 기본 창(밝은 배경) 기준이다.
- `ui/`·`materials/`·모형·그림을 고쳤으면 게임을 완전히 껐다 켜게 한다. 스크립트와 대사만 고쳤으면 월드에 다시 들어가면 된다.

## 여럿이 쓰는 월드

진행은 월드가 아니라 **플레이어에게** 저장한다(`player.setDynamicProperty`). 학생이 함께 들어와도 섞이지 않는다. 테두리와 파티클도 `player.setPropertyOverrideForEntity`, `player.spawnParticle` 로 그 학생에게만 보인다. 건물을 세우거나 바꾸는 이야기는 모두에게 보이므로 모둠별로 월드를 나눈다.

## 모형 만들기

표지판·상자·푯말처럼 각진 것은 `.geo.json` 에 상자 몇 개를 적고 그림(PNG)을 코드로 찍어 만든다. 사람·동물은 게임에 있는 모형(`geometry.villager.v1.8` 등)을 쓰거나, 사용자가 블록벤치로 만든 파일을 연결한다.

## 더 해 볼 만한 것 (Village Square 에서 봤지만 직접 만들어 보지 않음)

- 지점을 이은 길을 따라 안내: 지금 견본은 직선이라 벽을 돌아가지 못한다.
- 컷신: 대사마다 `player.camera.setCamera("minecraft:free", …)`, 이동·시점은 `inputPermissions` 로 잠그고 끝나면 푼다.
- 모두 해 보고 고르기: 여러 결과를 차례로 본 뒤 하나를 정한다.
- 선택이 마을에 남기: `world.structureManager` 로 결과에 맞는 건물을 놓는다.
- 구역마다 배경 소리.

다른 사람이 만든 월드에서는 **방식만 배우고 파일·그림·대사는 옮기지 않는다.**
