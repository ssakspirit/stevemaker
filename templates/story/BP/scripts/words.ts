// 낱말 벽: 표지판에서 얻은 낱말을 뜻풀이에 맞게 고르면 벽에 새겨진다. 벽 모습은 학생마다 다르다. 대사는 dialogue/wall.dialogue.json
import { system, world, type Entity, type Player } from "@minecraft/server";
import { NS, report } from "./core.js";
import { dialogue } from "./dialogue.js";
import { contribute } from "./fund.js";
import { openPlots } from "./plots.js";
import { stageOf, type Island } from "./progress.js";

export const WALL = `${NS}:wall`;
export const WALL_NAME = "낱말 벽";

// 표지판에서 얻는 낱말. 이 순서로 벽에 새긴다. 벽 그림(textures/entity/<ns>_wall1~3)에도 이 글자가 있다.
export const WORDS: Record<Island, string> = { jeju: "한라산", ulleung: "성인봉", dokdo: "동도와 서도" };
export const WORD_COUNT = 3;

const CARVED = `${NS}:carved`;     // 플레이어에게 저장하는 이름이자 벽 엔티티의 속성 이름

export function carvedBy(player: Player): number {
  const saved = player.getDynamicProperty(CARVED);
  return typeof saved === "number" ? saved : 0;
}

export function resetWords(player: Player): void {
  player.setDynamicProperty(CARVED, undefined);
}

type SceneId = "early" | "q0" | "q1" | "q2" | "yes0" | "yes1" | "yes2" | "done";
const QUESTIONS: SceneId[] = ["q0", "q1", "q2"];
const next = (player: Player): SceneId => QUESTIONS[carvedBy(player)] ?? "done";

const carve = (index: number) => (player: Player): void => {
  if (carvedBy(player) !== index) return;
  player.setDynamicProperty(CARVED, index + 1);
  show(player);
  player.playSound("use.stone");
  player.playSound("random.orb");
  if (contribute(player, index + 1)) openPlots();
};

dialogue<SceneId>({
  name: "wall",
  npc: WALL,
  start: (player) => (stageOf(player) === "done" ? next(player) : "early"),
  enter: { yes0: carve(0), yes1: carve(1), yes2: carve(2) },
  links: { next },
  shot: (_player, wall) => {
    const { x, y, z } = wall.location;
    const yaw = (wall.getRotation().y * Math.PI) / 180;
    return { from: { x: x - Math.sin(yaw) * 4.5, y: y + 1.4, z: z + Math.cos(yaw) * 4.5 }, look: { x, y: y + 0.6, z }, ease: 0.6 };
  },
});

// 가까운 벽을 이 학생이 새긴 만큼 보여 준다.
function show(player: Player): void {
  const walls: Entity[] = player.dimension.getEntities({ type: WALL, location: player.location, maxDistance: 64 });
  for (const wall of walls) player.setPropertyOverrideForEntity(wall, CARVED, carvedBy(player));
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try {
        show(player);
      } catch (e) {
        report("낱말 벽", e);
      }
    }
  }, 20);
});
