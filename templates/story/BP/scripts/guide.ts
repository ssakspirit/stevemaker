// 길 안내와 주목 효과: 발 앞에서 목표 쪽으로(찍어 둔 길이 있으면 그 길을 따라) 흐르는 빛, 목표 위 느낌표, 테두리. 모두 필요한 사람에게만 보인다.
import {
  LocationInUnloadedChunkError, LocationOutOfWorldBoundariesError, MolangVariableMap,
  system, world, type Entity, type Player, type Vector3,
} from "@minecraft/server";
import { report } from "./core.js";
import { floorAt } from "./ground.js";
import { route } from "./roads.js";

export interface GuideOptions {
  target: (player: Player) => Entity | undefined; // 이 사람이 지금 가야 할 곳. 없으면 안내하지 않는다
  outline: string;                      // 테두리를 켜는 엔티티 속성(client_sync 여야 한다)
  mark: string;                         // 목표 위에 띄울 파티클
  markHeight: (target: Entity) => number;
}

const NEAR = 3;     // 이보다 가까우면 흐르는 빛을 멈춘다
const LIGHT = "minecraft:balloon_gas_particle";

export function guideTo(options: GuideOptions): void {
  const targets = new Map<string, Entity>();  // 사람 id → 지금 안내하는 목표
  const ways = new Map<string, Vector3[]>();  // 사람 id → 목표까지 지나갈 점들
  let step = 0;

  // 1초마다: 갈 곳을 다시 정하고 테두리와 느낌표를 새로 보인다.
  const refresh = (player: Player) => {
    const before = targets.get(player.id);
    const target = options.target(player);
    if (before?.isValid && before.id !== target?.id) player.setPropertyOverrideForEntity(before, options.outline, false);
    if (!target) {
      targets.delete(player.id);
      return;
    }
    targets.set(player.id, target);
    ways.set(player.id, route(player.dimension.id, player.location, target.location));
    player.setPropertyOverrideForEntity(target, options.outline, true);
    const { x, y, z } = target.location;
    dot(player, options.mark, { x, y: y + options.markHeight(target), z });
  };

  // 0.1초마다: 발 앞 1~12칸 가운데 네 곳에 점을 찍고 한 칸씩 민다.
  const flow = (player: Player) => {
    const target = targets.get(player.id);
    if (!target?.isValid || target.dimension.id !== player.dimension.id) return;
    const from = player.location;
    if (Math.hypot(target.location.x - from.x, target.location.z - from.z) <= NEAR) return;
    const way = ways.get(player.id) ?? [target.location];
    dropPassed(way, from);
    const lights = lightsAlong(player, way, 12);
    for (const offset of [0, 3, 6, 9]) {
      const ahead = ((step + offset) % 12) + 1;
      const at = lights[ahead - 1];
      if (at) dot(player, LIGHT, { x: at.x, y: at.y + 0.3, z: at.z }, drift());
    }
  };

  world.afterEvents.worldLoad.subscribe(() => {
    system.runInterval(() => each("주목 효과", refresh), 20);
    system.runInterval(() => { step++; each("길 안내", flow); }, 2);
  });
  world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    targets.delete(playerId);
    ways.delete(playerId);
  });
}

const dist = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// 길을 다시 정하기 전까지 지나온 점은 버린다. 마지막 점(목표)은 남긴다.
function dropPassed(way: Vector3[], from: Vector3): void {
  for (;;) {
    const [first, second] = way;
    if (!first || !second) return;
    if (dist(from, first) > 1.5 && dist(from, second) > dist(first, second)) return;
    way.shift();
  }
}

// 길을 따라 1칸, 2칸 … count 칸 앞의 바닥 위 자리. 목표를 지나면 거기서 끝난다.
function lightsAlong(player: Player, way: Vector3[], count: number): Vector3[] {
  const from = player.location;
  const recorded = way.length > 1;
  const lights: Vector3[] = [];
  let y = from.y;
  for (let far = 1; far <= count; far++) {
    const at = along(from, way, far);
    if (!at) break;
    if (recorded) {
      // 찍은 길: 점에 적힌 높이가 맞으므로 거기서 가까운 바닥을 찾는다.
      y = floorAt(player.dimension, at, 2) ?? at.y;
    } else {
      // 직선: 발밑에서부터 한 칸씩 바닥을 따라간다. 뛰어오를 수 없는 벽을 만나면 높이를 그대로 두고 지나간다.
      y = floorAt(player.dimension, { ...at, y }, 1.25) ?? y;
    }
    lights.push({ x: at.x, y, z: at.z });
  }
  return lights;
}

// 길을 따라 far 칸 간 곳. 목표보다 멀면 undefined
function along(from: Vector3, way: Vector3[], far: number): Vector3 | undefined {
  let a = from, left = far;
  for (const b of way) {
    const d = dist(a, b);
    if (left < d) {
      const t = left / d;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
    }
    left -= d;
    a = b;
  }
  return undefined;
}

function each(what: string, fn: (player: Player) => void): void {
  for (const player of world.getAllPlayers()) {
    try {
      fn(player);
    } catch (e) {
      report(what, e);
    }
  }
}

// 그 사람에게만 보이는 점 하나. 불러오지 않은 곳이면 그 점만 건너뛴다.
function dot(player: Player, effect: string, at: Vector3, vars?: MolangVariableMap): void {
  try {
    player.spawnParticle(effect, at, vars);
  } catch (e) {
    if (e instanceof LocationInUnloadedChunkError || e instanceof LocationOutOfWorldBoundariesError) return;
    throw e;
  }
}

let driftVars: MolangVariableMap | undefined;
function drift(): MolangVariableMap {
  if (!driftVars) {
    driftVars = new MolangVariableMap();
    driftVars.setVector3("variable.direction", { x: 0, y: 0.2, z: 0 });
  }
  return driftVars;
}
