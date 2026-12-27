// 섬 표지판: 찾는 중인 사람이 가까이 가면 설명이 저절로 열린다. 대사는 dialogue/sign.dialogue.json 에 있다.
import { system, world, type Entity, type Player } from "@minecraft/server";
import { report } from "./core.js";
import { dialogue, isBusy, startDialogue } from "./dialogue.js";
import { isMatching } from "./match.js";
import { ISLANDS, foundBy, markFound, stageOf, type Island } from "./progress.js";
import { WORDS } from "./words.js";

export const SIGN = "__NS__:sign";
export const SIGN_NAMES: Record<Island, string> = { jeju: "제주도", ulleung: "울릉도", dokdo: "독도" };
const NEAR = 3; // 이만큼 다가가면 열린다

// 어느 섬 표지판인지는 엔티티 태그로 적어 둔다.
export function islandOf(sign: Entity): Island | undefined {
  return ISLANDS.find((i) => sign.hasTag(i));
}

// 이 사람이 아직 읽지 않은 표지판. 가까운 것부터
export function unread(player: Player, maxDistance: number): Entity[] {
  const found = foundBy(player);
  return player.dimension
    .getEntities({ type: SIGN, location: player.location, maxDistance, closest: 100 })
    .filter((sign) => {
      const island = islandOf(sign);
      return island !== undefined && !found.includes(island);
    });
}

const read = (island: Island) => (player: Player): void => {
  if (!markFound(player, island)) return;
  player.playSound("random.orb");
  player.sendMessage(`§a낱말을 얻었다: §f${WORDS[island]}`);
};

dialogue<Island>({
  name: "sign",
  npc: SIGN,
  start: (_player, sign) => islandOf(sign) ?? "jeju",
  enter: { jeju: read("jeju"), ulleung: read("ulleung"), dokdo: read("dokdo") },
});

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    if (isMatching()) return; // 달리는 중에 설명이 열리지 않게
    for (const player of world.getAllPlayers()) {
      try {
        if (stageOf(player) !== "signs" || isBusy(player)) continue;
        const [sign] = unread(player, NEAR);
        if (sign) startDialogue(player, sign);
      } catch (e) {
        report("표지판", e);
      }
    }
  }, 5);
});
