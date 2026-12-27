// 대화하는 동안 핫바 같은 화면 표시를 숨긴다. 창이 바뀌는 짧은 틈에 핫바가 비치지 않게 하려는 것이다.
import { HudElement, HudVisibility, world, type Player } from "@minecraft/server";
import { NS, report } from "./core.js";

// 숨긴 항목을 사람마다 적어 둔다. 대화 도중에 나가도 다시 들어올 때 되돌릴 수 있다.
const KEY = `${NS}:hud`;
const ALL = Object.values(HudElement).filter((e): e is HudElement => typeof e === "number");

export function hideHud(player: Player): void {
  showHud(player); // 지난번에 되돌리지 못한 것이 있으면 먼저 되돌린다
  const already = player.onScreenDisplay.getHiddenHudElements();
  const mine = ALL.filter((e) => !already.includes(e)); // 다른 곳에서 숨긴 것은 건드리지 않는다
  if (mine.length === 0) return;
  player.setDynamicProperty(KEY, mine.join(","));
  player.onScreenDisplay.setHudVisibility(HudVisibility.Hide, mine);
}

export function showHud(player: Player): void {
  const saved = player.getDynamicProperty(KEY);
  if (typeof saved !== "string") return;
  const mine = saved.split(",").map(Number);
  player.onScreenDisplay.setHudVisibility(HudVisibility.Reset, ALL.filter((e) => mine.includes(e)));
  player.setDynamicProperty(KEY, undefined);
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;
  try {
    showHud(player);
  } catch (e) {
    report("화면 표시 되돌리기", e);
  }
});
