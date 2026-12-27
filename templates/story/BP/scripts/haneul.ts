// 하늘이: 섬 퀴즈를 내고 표지판 찾기를 맡기는 안내원. 대사는 dialogue/haneul.dialogue.json 에 있다.
import { ItemStack, type Player } from "@minecraft/server";
import { NS } from "./core.js";
import { play } from "./camera.js";
import { closeUp, dialogue } from "./dialogue.js";
import { giveHome } from "./home.js";
import { setStage, stageOf, type Stage } from "./progress.js";
import { SIGN_NAMES, islandOf, unread } from "./signs.js";

export const HANEUL = "__NS__:guide";
export const HANEUL_NAME = "하늘이";
export const GIFT = `${NS}:gift`; // 선물을 받았는지. 다시 해도 한 번만 준다

// 장면 이름. dialogue/haneul.dialogue.json 의 scene_tag 는 "haneul.<장면>" 이다.
type SceneId = "hello" | "who" | "quiz" | "no_jeju" | "no_ulleung" | "no_ganghwa" | "right" | "searching" | "finish" | "again";

const FIRST: Record<Stage, SceneId> = { meet: "hello", signs: "searching", back: "finish", done: "again" };
const wrong = (player: Player): void => player.playSound("note.bass");

dialogue<SceneId>({
  name: "haneul",
  npc: HANEUL,
  start: (player) => FIRST[stageOf(player)],
  enter: {
    hello: (player) => setStage(player, "meet"), // 마친 뒤 "처음부터 다시"를 골랐을 때도 여기로 온다
    no_jeju: wrong,
    no_ulleung: wrong,
    no_ganghwa: wrong,
    right: (player) => {
      player.playSound("random.levelup");
      setStage(player, "signs");
      giveHome(player);
    },
    finish: (player) => {
      setStage(player, "done");
      player.playSound("random.levelup");
      gift(player);
    },
  },
  links: { tour },
  shot: closeUp,
});

// 찾아갈 표지판을 하나씩 비춰 준다.
function tour(player: Player): void {
  const shots = unread(player, 64).map((sign) => {
    const { x, y, z } = sign.location;
    const yaw = (sign.getRotation().y * Math.PI) / 180;
    const island = islandOf(sign);
    return {
      from: { x: x - Math.sin(yaw) * 4, y: y + 2.2, z: z + Math.cos(yaw) * 4 },
      look: { x, y: y + 1, z },
      ease: 1.5,
      seconds: 2,
      text: island ? `§6${SIGN_NAMES[island]} 표지판` : "",
    };
  });
  void play(player, shots); // 오류는 play 가 알린다
}

function gift(player: Player): void {
  if (player.getDynamicProperty(GIFT) === true) return;
  const left = player.getComponent("minecraft:inventory")?.container.addItem(new ItemStack("minecraft:emerald", 1));
  if (left) player.dimension.spawnItem(left, player.location); // 가방이 꽉 찼으면 발밑에
  player.setDynamicProperty(GIFT, true);
  player.sendMessage(`§a${HANEUL_NAME}에게 에메랄드를 받았다!`);
}
