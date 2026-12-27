// 섬 탐험: 단계마다 화면 아래에 할 일을 띄우고, 가야 할 곳으로 안내한다.
import { system, world, type Entity, type Player, type Vector3 } from "@minecraft/server";
import { asPlayer, command, reply, report } from "./core.js";
import { boardGoal, boardTarget, boardText, ROBOT } from "./boards.js";
import { cubeGoal, cubeTarget, cubeText } from "./cubes.js";
import { isBusy } from "./dialogue.js";
import { guideTo } from "./guide.js";
import { GIFT, HANEUL, HANEUL_NAME } from "./haneul.js";
import { matchText } from "./match.js";
import { ahead } from "./place.js";
import { ISLANDS, foundBy, setStage, stageOf } from "./progress.js";
import { shopGoal, shopTarget, shopText } from "./train.js";
import { SIGN, SIGN_NAMES, islandOf, unread } from "./signs.js";
import { KEEPER, KEEPER_NAME, buildModels, choiceOf, removeModels, resetTidal } from "./tidal.js";
import { plotGoal, plotTarget, POST, postName } from "./plots.js";
import { WALL, WALL_NAME, WORD_COUNT, carvedBy, resetWords } from "./words.js";

const RANGE = 64; // 이보다 멀면 안내하지 않는다

const nearest = (player: Player, type: string): Entity | undefined =>
  player.dimension.getEntities({ type, location: player.location, maxDistance: RANGE, closest: 1 })[0];

// 섬 탐험을 마치면 낱말 벽, 갯벌 이야기, 문제판, 쌓기틀, 로봇 가르치기, 모둠 터 차례로 이어진다. 세워 두지 않은 것은 건너뛴다.
const wallFor = (player: Player): Entity | undefined => (carvedBy(player) >= WORD_COUNT ? undefined : nearest(player, WALL));
const keeperFor = (player: Player): Entity | undefined => (choiceOf(player) ? undefined : nearest(player, KEEPER));

const placeText = (player: Player): string | undefined => matchText() ?? boardText(player) ?? cubeText(player) ?? shopText(player);

export function goalText(player: Player): string | undefined {
  const now = placeText(player); // 대결하는 동안과 문제판, 쌓기틀, 로봇 작업장 앞에서는 어느 단계든 그 글을 보인다
  if (now) return now;
  switch (stageOf(player)) {
    case "meet": return `§6${HANEUL_NAME}에게 말 걸기`;
    case "signs": return `§6섬 표지판 찾기 §f${foundBy(player).length} / ${ISLANDS.length}`;
    case "back": return `§6${HANEUL_NAME}에게 돌아가기`;
    case "done":
      if (wallFor(player)) return `§6${WALL_NAME} 채우기 §f${carvedBy(player)} / ${WORD_COUNT}`;
      return keeperFor(player) ? `§6${KEEPER_NAME}에게 말 걸기` : boardGoal(player) ?? cubeGoal(player) ?? shopGoal(player) ?? plotGoal(player);
  }
}

function goalTarget(player: Player): Entity | undefined {
  if (placeText(player)) return undefined;
  switch (stageOf(player)) {
    case "meet":
    case "back": return nearest(player, HANEUL);
    case "signs": return unread(player, RANGE)[0];
    case "done": return wallFor(player) ?? keeperFor(player) ?? boardTarget(player) ?? cubeTarget(player) ?? shopTarget(player) ?? plotTarget(player);
  }
}

guideTo({
  target: goalTarget,
  outline: "__NS__:outline",
  mark: "__NS__:mark",
  markHeight: (target) => ({ [SIGN]: 2.1, [POST]: 2.1, [WALL]: 2.7, [ROBOT]: 1.9 })[target.typeId] ?? 2.9,
});

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try {
        fixNames(player);
        const goal = isBusy(player) ? undefined : goalText(player);
        if (goal) player.onScreenDisplay.setActionBar(goal);
      } catch (e) {
        report("목표 표시", e);
      }
    }
  }, 20);
});

// NPC 기능이 붙은 엔티티는 생긴 직후 이름이 "NPC" 로 덮인다. 1초마다 보고 제 이름을 다시 붙인다.
// 처음 본 것은 다음 차례에 한 번 지웠다가 붙인다(값은 맞는데 화면에만 "NPC" 로 남는 경우까지 고친다).
const seen = new Map<string, number>();

function nameOf(entity: Entity): string | undefined {
  if (entity.typeId === HANEUL) return HANEUL_NAME;
  if (entity.typeId === KEEPER) return KEEPER_NAME;
  if (entity.typeId === WALL) return WALL_NAME;
  if (entity.typeId === POST) return postName(entity);
  const island = islandOf(entity);
  return island && SIGN_NAMES[island];
}

function fixNames(player: Player): void {
  for (const type of [HANEUL, SIGN, KEEPER, WALL, POST]) {
    for (const entity of player.dimension.getEntities({ type, location: player.location, maxDistance: RANGE })) {
      const name = nameOf(entity);
      if (!name) continue;
      const times = seen.get(entity.id) ?? 0;
      if (times < 2) seen.set(entity.id, times + 1);
      if (times === 1) entity.nameTag = "";
      if (entity.nameTag !== name) entity.nameTag = name;
    }
  }
}

// ---- 게임 안 명령: /scriptevent __NS__:<이름>

function removeAll(player: Player, types: string[]): number {
  const all = types.flatMap((type) => player.dimension.getEntities({ type }));
  for (const entity of all) entity.remove();
  return all.length;
}

function put(player: Player, type: string, name: string, at: Vector3, tag?: string): void {
  const entity = player.dimension.spawnEntity(type, at);
  entity.nameTag = name;
  if (tag) entity.addTag(tag);
  entity.setRotation({ x: 0, y: player.getRotation().y + 180 });
}

// 시험용: 하늘이는 두 칸 앞에, 표지판 셋은 열네 칸 앞에 부채꼴로 세운다. 이미 있으면 옮긴다.
command("spawn", (src) => {
  const player = asPlayer(src);
  if (!player) return;
  removeAll(player, [HANEUL, SIGN]);
  put(player, HANEUL, HANEUL_NAME, ahead(player, 2));
  ISLANDS.forEach((island, i) => put(player, SIGN, SIGN_NAMES[island], ahead(player, 14, (i - 1) * 50), island));
  reply(player, `§a${HANEUL_NAME}와 섬 표지판 ${ISLANDS.length}개를 세웠다.`);
});

// 표지판 하나를 지금 서 있는 자리로 옮긴다: /scriptevent __NS__:sign jeju
command("sign", (src, message) => {
  const player = asPlayer(src);
  if (!player) return;
  const island = ISLANDS.find((i) => i === message);
  if (!island) return reply(player, `§c뒤에 섬 이름을 붙인다: ${ISLANDS.join(", ")}`);
  for (const old of player.dimension.getEntities({ type: SIGN })) if (islandOf(old) === island) old.remove();
  put(player, SIGN, SIGN_NAMES[island], player.location, island);
  reply(player, `§a${SIGN_NAMES[island]} 표지판을 여기에 세웠다.`);
});

// 갯벌 모형 둘을 열여덟 칸 앞에 만들고 지킴이를 세운다. 원래 있던 것은 저장해 두었다가 remove 때 되돌린다.
command("tidal", (src) => {
  const player = asPlayer(src);
  if (!player) return;
  removeModels(); // 앞서 만든 모형 위를 땅으로 보지 않게 먼저 치운다
  removeAll(player, [KEEPER]);
  const at = ahead(player, 18);
  if (!buildModels(player.dimension, { ...at, y: at.y - 1 })) return reply(player, "§c이미 만들어 둔 다른 자리와 겹친다. 다른 곳에서 다시 한다.");
  put(player, KEEPER, KEEPER_NAME, ahead(player, 3));
  reply(player, `§a갯벌 모형과 ${KEEPER_NAME}를 세웠다. 원래 땅은 /scriptevent __NS__:remove 로 되돌린다.`);
});

// 낱말 벽을 다섯 칸 앞에 세운다. 이미 있으면 옮긴다.
command("wall", (src) => {
  const player = asPlayer(src);
  if (!player) return;
  removeAll(player, [WALL]);
  put(player, WALL, WALL_NAME, ahead(player, 5));
  reply(player, `§a${WALL_NAME}을 세웠다.`);
});

command("remove", (src) => {
  const player = asPlayer(src);
  if (!player) return;
  const count = removeAll(player, [HANEUL, SIGN, KEEPER, WALL]);
  reply(player, `NPC 와 표지판, 낱말 벽 ${count}개를 치웠다.` + (removeModels() ? " 갯벌 모형 자리도 되돌렸다." : ""));
});

export function resetPlayer(player: Player): void {
  setStage(player, "meet");
  resetTidal(player);
  resetWords(player);
  player.setDynamicProperty(GIFT, undefined);
}

command("reset", (src) => {
  const player = asPlayer(src);
  if (!player) return;
  resetPlayer(player);
  reply(player, "내 진행 기록을 지웠다. 처음부터 다시 할 수 있다.");
});
