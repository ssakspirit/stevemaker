// 구역마다 다른 배경 소리. 그 구역에 있는 사람에게만 들린다. 소리 파일은 앞뒤가 옅어지게 만들어 겹쳐 이어 붙인다.
import { system, world, type Dimension, type Player, type Vector3 } from "@minecraft/server";
import { NS, report } from "./core.js";

export const SOUNDS = {
  sea: { name: "파도", id: `${NS}.sea`, ticks: 140 },
  forest: { name: "새소리", id: `${NS}.forest`, ticks: 140 },
} as const;
export type SoundKind = keyof typeof SOUNDS;

interface Zone extends Vector3 {
  kind: SoundKind;
  dim: string;
  far: number;
  name?: string; // 다른 기능이 놓은 소리. 그 기능이 이 이름으로 치운다
}

const KEY = `${NS}:zones`;
let zones: Zone[] | undefined;
const until = new Map<string, number>(); // 사람 → 지금 소리가 끝나는 때

function all(): Zone[] {
  if (!zones) {
    const saved = world.getDynamicProperty(KEY);
    zones = typeof saved === "string" ? (JSON.parse(saved) as Zone[]) : [];
  }
  return zones;
}

function keep(next: Zone[]): void {
  zones = next;
  world.setDynamicProperty(KEY, next.length ? JSON.stringify(next) : undefined);
}

function zoneAt(player: Player): Zone | undefined {
  const p = player.location;
  return all()
    .map((z) => ({ z, far: Math.hypot(z.x - p.x, z.y - p.y, z.z - p.z) }))
    .filter(({ z, far }) => z.dim === player.dimension.id && far <= z.far)
    .sort((a, b) => a.far - b.far)[0]?.z;
}

export function addZone(dimension: Dimension, at: Vector3, kind: SoundKind, far = 16, name?: string): void {
  keep([...all(), { kind, dim: dimension.id, far, x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z), ...(name ? { name } : {}) }]);
}

export function removeNamed(name: string): void {
  keep(all().filter((z) => z.name !== name));
}

// 지금 서 있는 곳의 소리를 지운다. 지운 소리의 이름을 돌려준다.
export function removeZone(player: Player): string | undefined {
  const here = zoneAt(player);
  if (!here) return undefined;
  keep(all().filter((z) => z !== here));
  return SOUNDS[here.kind].name;
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try {
        if (system.currentTick < (until.get(player.id) ?? 0)) continue;
        const zone = zoneAt(player);
        if (!zone) continue;
        const sound = SOUNDS[zone.kind];
        player.playSound(sound.id, { volume: 0.6 });
        until.set(player.id, system.currentTick + sound.ticks);
      } catch (e) {
        report("배경 소리", e);
      }
    }
  }, 10);
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => { until.delete(playerId); });
