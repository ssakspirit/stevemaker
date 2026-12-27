// 돌아가기 신호기: 길을 잃으면 마지막으로 이야기한 곳으로 돌아간다. 버리거나 잃어버릴 수 없다.
import { ItemLockMode, ItemStack, world, type Player, type Vector3 } from "@minecraft/server";
import { MessageFormData } from "@minecraft/server-ui";
import { NS, report } from "./core.js";
import { isBusy, onTalk } from "./dialogue.js";
import { stageOf } from "./progress.js";

const ITEM = `${NS}:home`;
const LAST = `${NS}:last`; // 마지막으로 이야기한 자리

interface Spot extends Vector3 {
  dim: string;
}

onTalk((player) => {
  const { x, y, z } = player.location;
  const spot: Spot = { x, y, z, dim: player.dimension.id };
  player.setDynamicProperty(LAST, JSON.stringify(spot));
});

export function giveHome(player: Player): void {
  const bag = player.getComponent("minecraft:inventory")?.container;
  if (!bag) return;
  for (let i = 0; i < bag.size; i++) if (bag.getItem(i)?.typeId === ITEM) return;
  const item = new ItemStack(ITEM, 1);
  item.lockMode = ItemLockMode.inventory;
  item.keepOnDeath = true;
  if (bag.addItem(item)) player.sendMessage("§c가방이 꽉 차서 돌아가기 신호기를 받지 못했다.");
}

async function goBack(player: Player): Promise<void> {
  const saved = player.getDynamicProperty(LAST);
  if (typeof saved !== "string" || isBusy(player)) return;
  const answer = await new MessageFormData()
    .title("돌아가기")
    .body("마지막으로 이야기한 곳으로 돌아갈까요?")
    .button1("돌아가기")
    .button2("여기 있기")
    .show(player);
  if (answer.selection !== 0 || !player.isValid) return;
  const { dim, ...at } = JSON.parse(saved) as Spot;
  player.teleport(at, { dimension: world.getDimension(dim) });
  player.playSound("mob.endermen.portal");
}

world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
  if (itemStack.typeId === ITEM) goBack(source).catch((e: unknown) => report("돌아가기", e));
});
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  try {
    if (initialSpawn && stageOf(player) !== "meet") giveHome(player);
  } catch (e) {
    report("돌아가기 신호기", e);
  }
});
