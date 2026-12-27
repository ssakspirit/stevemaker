// 길 안내와 주목 효과: 발 앞에서 목표 쪽으로 흐르는 빛, 목표 위 느낌표, 테두리. 모두 필요한 사람에게만 보인다.
import {
  LocationInUnloadedChunkError, LocationOutOfWorldBoundariesError, MolangVariableMap,
  system, world, type Entity, type Player, type Vector3,
} from "@minecraft/server";
import { report } from "./core.js";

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
    player.setPropertyOverrideForEntity(target, options.outline, true);
    const { x, y, z } = target.location;
    dot(player, options.mark, { x, y: y + options.markHeight(target), z });
  };

  // 0.1초마다: 발 앞 1~12칸 가운데 네 곳에 점을 찍고 한 칸씩 민다.
  const flow = (player: Player) => {
    const target = targets.get(player.id);
    if (!target?.isValid || target.dimension.id !== player.dimension.id) return;
    const from = player.location;
    const dx = target.location.x - from.x, dz = target.location.z - from.z;
    const far = Math.hypot(dx, dz);
    if (far <= NEAR) return;
    for (const offset of [0, 3, 6, 9]) {
      const ahead = ((step + offset) % 12) + 1;
      if (ahead >= far) continue; // 목표를 지나쳐 찍지 않는다
      dot(player, LIGHT, { x: from.x + (dx / far) * ahead, y: from.y + 0.3, z: from.z + (dz / far) * ahead }, drift());
    }
  };

  world.afterEvents.worldLoad.subscribe(() => {
    system.runInterval(() => each("주목 효과", refresh), 20);
    system.runInterval(() => { step++; each("길 안내", flow); }, 2);
  });
  world.afterEvents.playerLeave.subscribe(({ playerId }) => { targets.delete(playerId); });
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
