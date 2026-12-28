// 그림 카드 창: 물음 하나와 그림 카드 네 장까지. 고른 카드의 번호를 돌려준다(고르지 않고 닫으면 undefined).
// 스크립트는 보통 단추 창(ActionFormData)을 그대로 쓴다. 제목을 표시(MARK)로 시작하게 하면
// ui/server_form.json 이 알아보고 ui/__NS___pick.json 의 모양으로 그린다. 표시가 없는 창은 원래 모양 그대로다.
// 게임 안 확인: /scriptevent __NS__:pick
import { system, type Player } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { asPlayer, command, report } from "./core.js";

const MARK = "~c";
const MOST = 4; // 한 줄에 들어가는 카드 수

export interface Card {
  name: string;
  picture: string; // 리소스 팩 안의 그림 경로. 확장자는 뺀다("textures/items/apple")
}

export async function pick(player: Player, question: string, cards: Card[]): Promise<number | undefined> {
  const form = new ActionFormData().title(MARK).body(question);
  for (const card of cards.slice(0, MOST)) form.button(card.name, card.picture);
  // 명령을 친 직후에는 채팅창이 닫히는 중이라 취소된다. 잠깐 기다렸다가 다시 연다.
  for (let tries = 0; tries < 40 && player.isValid; tries++) {
    const answer = await form.show(player);
    if (answer.cancelationReason !== FormCancelationReason.UserBusy) return answer.selection;
    await system.waitTicks(5);
  }
  return undefined;
}

const FRUIT: Card[] = [
  { name: "사과", picture: "textures/items/apple" },
  { name: "당근", picture: "textures/items/carrot" },
  { name: "빵", picture: "textures/items/bread" },
  { name: "쿠키", picture: "textures/items/cookie" },
];

command("pick", (src) => {
  const player = asPlayer(src);
  if (!player) return;
  pick(player, "사과는 어느 것일까요?", FRUIT)
    .then((i) => player.sendMessage(i === undefined ? "고르지 않고 닫았다." : `고른 것: ${FRUIT[i]?.name}`))
    .catch((e: unknown) => report("pick", e));
});
