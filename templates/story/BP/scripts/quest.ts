// 섬 탐험: 단계마다 화면 아래에 할 일을 띄우고, 가야 할 곳으로 안내한다.
import { system, world, type Entity, type Player, type Vector3 } from "@minecraft/server";
import { asPlayer, command, reply, report } from "./core.js";
import { isTalking } from "./dialogue.js";
import { guideTo } from "./guide.js";
import { GIFT, HANEUL, HANEUL_NAME } from "./haneul.js";
import { ISLANDS, foundBy, setStage, stageOf } from "./progress.js";
import { SIGN, SIGN_NAMES, islandOf, unread } from "./signs.js";

const RANGE = 64; // 이보다 멀면 안내하지 않는다

function goalText(player: Player): string | undefined {
  switch (stageOf(player)) {
    case "meet": return `§6${HANEUL_NAME}에게 말 걸기`;
    case "signs": return `§6섬 표지판 찾기 §f${foundBy(player).length} / ${ISLANDS.length}`;
    case "back": return `§6${HANEUL_NAME}에게 돌아가기`;
    case "done": return undefined;
  }
}

function goalTarget(player: Player): Entity | undefined {
  switch (stageOf(player)) {
    case "meet":
    case "back":
      return player.dimension.getEntities({ type: HANEUL, location: player.location, maxDistance: RANGE, closest: 1 })[0];
    case "signs": return unread(player, RANGE)[0];
    case "done": return undefined;
  }
}

guideTo({
  target: goalTarget,
  outline: "__NS__:outline",
  mark: "__NS__:mark",
  markHeight: (target) => (target.typeId === SIGN ? 2.1 : 2.9),
});

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try {
        fixNames(player);
        const goal = isTalking(player) ? undefined : goalText(player);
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
  const island = islandOf(entity);
  return island && SIGN_NAMES[island];
}

function fixNames(player: Player): void {
  for (const type of [HANEUL, SIGN]) {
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

function removeAll(player: Player): number {
  const all = [HANEUL, SIGN].flatMap((type) => player.dimension.getEntities({ type }));
  for (const entity of all) entity.remove();
  return all.length;
}

function put(player: Player, type: string, name: string, at: Vector3, tag?: string): void {
  const entity = player.dimension.spawnEntity(type, at);
  entity.nameTag = name;
  if (tag) entity.addTag(tag);
  entity.setRotation({ x: 0, y: player.getRotation().y + 180 });
}

// 보는 방향에서 turn 도 돌린 쪽으로 far 칸 앞. 땅 높이는 플레이어 높이에서 가까운 곳부터 찾는다.
function ahead(player: Player, far: number, turn = 0): Vector3 {
  const yaw = ((player.getRotation().y + turn) * Math.PI) / 180;
  const at = { x: player.location.x - Math.sin(yaw) * far, y: Math.floor(player.location.y), z: player.location.z + Math.cos(yaw) * far };
  for (const dy of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
    const here = { ...at, y: at.y + dy };
    if (player.dimension.getBlock(here)?.isAir && player.dimension.getBlock({ ...here, y: here.y - 1 })?.isAir === false) return here;
  }
  const top = player.dimension.getTopmostBlock({ x: at.x, z: at.z });
  return top ? { ...at, y: top.location.y + 1 } : at;
}

// 시험용: 하늘이는 두 칸 앞에, 표지판 셋은 열네 칸 앞에 부채꼴로 세운다. 이미 있으면 옮긴다.
command("spawn", (src) => {
  const player = asPlayer(src);
  if (!player) return;
  removeAll(player);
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

command("remove", (src) => {
  const player = asPlayer(src);
  if (player) reply(player, `${HANEUL_NAME}와 표지판 ${removeAll(player)}개를 치웠다.`);
});

command("reset", (src) => {
  const player = asPlayer(src);
  if (!player) return;
  setStage(player, "meet");
  player.setDynamicProperty(GIFT, undefined);
  reply(player, "내 진행 기록을 지웠다. 처음부터 다시 할 수 있다.");
});
