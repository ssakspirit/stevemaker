// 갯벌 이야기: 메웠을 때와 지켰을 때를 모형으로 모두 보고 나서 자기 생각을 정한다. 정답은 없다.
// 모형은 모두에게 같고, 어느 쪽을 보는지는 카메라로 사람마다 다르게 한다. 그래서 여럿이 함께 해도 섞이지 않는다.
import { BlockPermutation, StructureSaveMode, world, type Dimension, type Entity, type Player, type Vector3 } from "@minecraft/server";
import type { Shot } from "./camera.js";
import { NS } from "./core.js";
import { closeUp, dialogue } from "./dialogue.js";
import { borrows, isFree } from "./land.js";
import { addZone, removeNamed } from "./sounds.js";

export const KEEPER = `${NS}:keeper`;
export const KEEPER_NAME = "갯벌 지킴이";

const FUTURES = ["fill", "keep"] as const;
type Future = (typeof FUTURES)[number];
export const FUTURE_NAMES: Record<Future, string> = { fill: "메우기", keep: "지키기" };

const SEEN = `${NS}:tidal_seen`;
const CHOICE = `${NS}:tidal_choice`;

function seenBy(player: Player): Future[] {
  const saved = player.getDynamicProperty(SEEN);
  const names = typeof saved === "string" ? saved.split(",") : [];
  return FUTURES.filter((f) => names.includes(f));
}

export function choiceOf(player: Player): Future | undefined {
  const saved = player.getDynamicProperty(CHOICE);
  return FUTURES.find((f) => f === saved);
}

export function resetTidal(player: Player): void {
  player.setDynamicProperty(SEEN, undefined);
  player.setDynamicProperty(CHOICE, undefined);
}

type SceneId = "hello" | "fill" | "keep" | "more_fill" | "more_keep" | "choose" | "chose_fill" | "chose_keep" | "again";

const saw = (f: Future) => (player: Player): void => {
  player.setDynamicProperty(SEEN, [...new Set([...seenBy(player), f])].join(","));
};
const chose = (f: Future) => (player: Player): void => {
  player.setDynamicProperty(CHOICE, f);
  player.playSound("random.orb");
};

dialogue<SceneId>({
  name: "tidal",
  npc: KEEPER,
  start: (player) => (choiceOf(player) ? "again" : "hello"),
  enter: { fill: saw("fill"), keep: saw("keep"), chose_fill: chose("fill"), chose_keep: chose("keep") },
  // 둘 다 보기 전에는 고를 수 없다.
  links: {
    next: (player) => {
      const seen = seenBy(player);
      if (!seen.includes("fill")) return "more_fill";
      if (!seen.includes("keep")) return "more_keep";
      return "choose";
    },
  },
  shot: (player, npc, id) => (id === "fill" || id === "keep" ? modelShot(npc, id) : undefined) ?? closeUp(player, npc),
});

// ---- 모형

const PLACE = `${NS}:tidal_at`;              // 모형 왼쪽 앞 모서리(바닥 블록 높이)
const BEFORE = "mystructure:" + NS + "_tidal_before"; // 세우기 전 모습. 치울 때 되돌린다
const SIZE = 11, GAP = 3, HIGH = 6;
const OFFSET: Record<Future, number> = { fill: 0, keep: SIZE + GAP };

interface Placed extends Vector3 {
  dim: string;
}

function placed(): Placed | undefined {
  const saved = world.getDynamicProperty(PLACE);
  return typeof saved === "string" ? (JSON.parse(saved) as Placed) : undefined;
}

function modelShot(npc: Entity, f: Future): Shot | undefined {
  const at = placed();
  if (!at || at.dim !== npc.dimension.id || Math.hypot(at.x - npc.location.x, at.z - npc.location.z) > 48) return undefined;
  const x = at.x + OFFSET[f] + SIZE / 2;
  // 대화창이 아래를 가리므로 모형보다 조금 앞쪽 바닥을 본다.
  return { from: { x, y: at.y + 8, z: at.z + SIZE + 5 }, look: { x, y: at.y - 1, z: at.z + SIZE / 2 + 2 }, ease: 1.2 };
}

export function removeModels(): boolean {
  const at = placed();
  if (!at) return false;
  if (world.structureManager.get(BEFORE)) {
    world.structureManager.place(BEFORE, world.getDimension(at.dim), { x: at.x, y: at.y - 1, z: at.z });
    world.structureManager.delete(BEFORE);
  }
  world.setDynamicProperty(PLACE, undefined);
  removeNamed("tidal");
  return true;
}

borrows(() => {
  const at = placed();
  return at ? FUTURES.map((f) => ({ x: at.x + OFFSET[f], z: at.z, dim: at.dim, size: SIZE })) : [];
});

// ground: 모형이 놓일 바닥 블록 높이의 한가운데. 모둠 터나 문제판과 겹치면 세우지 않고 false
export function buildModels(dimension: Dimension, ground: Vector3): boolean {
  removeModels();
  const at = { x: Math.floor(ground.x) - Math.floor(SIZE + GAP / 2), y: Math.floor(ground.y), z: Math.floor(ground.z) - Math.floor(SIZE / 2) };
  if (!isFree(dimension.id, FUTURES.map((f) => ({ x: at.x + OFFSET[f], z: at.z })), SIZE)) return false;
  const wide = SIZE * 2 + GAP;
  world.structureManager.createFromWorld(BEFORE, dimension, { ...at, y: at.y - 1 },
    { x: at.x + wide - 1, y: at.y + HIGH, z: at.z + SIZE - 1 }, { includeEntities: false, saveMode: StructureSaveMode.World });
  world.setDynamicProperty(PLACE, JSON.stringify({ ...at, dim: dimension.id }));
  addZone(dimension, ground, "sea", 24, "tidal");

  const put = (f: Future, x: number, y: number, z: number, block: string, states?: Record<string, number>): void =>
    dimension.setBlockPermutation({ x: at.x + OFFSET[f] + x, y: at.y + y, z: at.z + z }, BlockPermutation.resolve(block, states));

  for (const f of FUTURES) {
    for (let x = 0; x < SIZE; x++) {
      for (let z = 0; z < SIZE; z++) {
        const rim = x === 0 || z === 0 || x === SIZE - 1 || z === SIZE - 1;
        put(f, x, -1, z, "minecraft:dirt");
        for (let y = 1; y <= HIGH; y++) put(f, x, y, z, "minecraft:air");
        put(f, x, 0, z, rim ? "minecraft:oak_planks" : f === "keep" ? "minecraft:mud" : "minecraft:dirt");
      }
    }
  }

  // 지키기: 물길이 굽이치는 갯벌, 갈대, 바닥의 알 무늬
  const creek: Record<number, number[]> = { 1: [3, 4], 2: [4, 5], 3: [5], 4: [5, 6], 5: [6, 7], 6: [7], 7: [6, 7], 8: [5, 6], 9: [4, 5] };
  for (const [z, xs] of Object.entries(creek)) for (const x of xs) put("keep", x, 0, Number(z), "minecraft:water");
  for (const [x, z] of [[2, 1], [3, 2], [4, 4], [8, 5], [8, 6], [7, 8], [3, 9]] as const) {
    put("keep", x, 1, z, "minecraft:reeds");
    put("keep", x, 2, z, "minecraft:reeds");
  }
  put("keep", 4, 1, 1, "minecraft:waterlily");
  put("keep", 6, 1, 8, "minecraft:waterlily");
  for (const [x, z] of [[2, 4], [2, 7], [8, 2], [9, 8], [4, 7]] as const) put("keep", x, 1, z, "minecraft:turtle_egg");

  // 메우기: 왼쪽은 밭, 가운데 길, 오른쪽은 집 두 채
  for (let z = 1; z < SIZE - 1; z++) {
    put("fill", 3, 0, z, "minecraft:water");
    for (const x of [1, 2, 4]) {
      put("fill", x, 0, z, "minecraft:farmland", { moisturized_amount: 7 });
      put("fill", x, 1, z, "minecraft:wheat", { growth: 7 });
    }
    put("fill", 5, 0, z, "minecraft:gray_concrete");
  }
  for (const z0 of [1, 6]) {
    for (let x = 6; x < 10; x++) {
      for (let z = z0; z < z0 + 4; z++) {
        const wall = x === 6 || x === 9 || z === z0 || z === z0 + 3;
        if (wall) {
          put("fill", x, 1, z, "minecraft:stone_bricks");
          const window = (x === 6 && z !== z0 && z !== z0 + 3) || (z === z0 + 3 && x !== 6 && x !== 9);
          put("fill", x, 2, z, window ? "minecraft:glass" : "minecraft:stone_bricks");
        }
        put("fill", x, 3, z, "minecraft:brick_block");
      }
    }
  }
  return true;
}
