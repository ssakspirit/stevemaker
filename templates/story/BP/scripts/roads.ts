// 길 그물: 교사가 걸은 자리를 점으로 이어 두고, 학생이 있는 곳에서 목표까지 가장 짧은 길을 찾는다.
import { system, world, type Player, type Vector3 } from "@minecraft/server";
import { NS, report } from "./core.js";

interface Roads {
  at: Vector3[];        // 점(발 높이)
  next: number[][];     // 점마다 이어진 점들
  version: number;      // 바뀔 때마다 오른다
}

const STEP = 2;         // 이만큼 걸을 때마다 점을 찍는다
const JOIN = 1.5;       // 이보다 가까운 점이 있으면 새로 찍지 않고 그 점에 잇는다
const JUMP = 8;         // 한 번에 이보다 멀리 옮겨 갔으면(순간이동) 잇지 않는다
const REACH = 12;       // 목표가 길에서 이보다 멀면 그 길을 쓰지 않는다
const MAX_TEXT = 30000; // 문자열 속성 하나에 넣을 수 있는 크기(32767)보다 조금 작게

const loaded = new Map<string, Roads>();                          // 차원 → 길
const recording = new Map<string, { last?: number; dim: string }>(); // 교사 → 마지막에 찍은 점

const key = (dim: string): string => `${NS}:roads:${dim}`;
const dist = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function roadsOf(dim: string): Roads {
  const have = loaded.get(dim);
  if (have) return have;
  const roads: Roads = { at: [], next: [], version: 0 };
  const saved = world.getDynamicProperty(key(dim));
  if (typeof saved === "string") {
    const [points = "", links = ""] = saved.split("|");
    for (const p of points.split(";").filter(Boolean)) {
      const [x = 0, y = 0, z = 0] = p.split(",").map(Number);
      roads.at.push({ x: x + 0.5, y, z: z + 0.5 });
      roads.next.push([]);
    }
    for (const l of links.split(";").filter(Boolean)) {
      const [a = 0, b = 0] = l.split(",").map(Number);
      join(roads, a, b);
    }
  }
  loaded.set(dim, roads);
  return roads;
}

function join(roads: Roads, a: number, b: number): void {
  const from = roads.next[a], to = roads.next[b];
  if (a === b || !from || !to || from.includes(b)) return;
  from.push(b);
  to.push(a);
}

function save(dim: string, roads: Roads): boolean {
  const points = roads.at.map((p) => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`).join(";");
  const links = roads.next.flatMap((to, a) => to.filter((b) => b > a).map((b) => `${a},${b}`)).join(";");
  const text = `${points}|${links}`;
  if (text.length > MAX_TEXT) return false;
  world.setDynamicProperty(key(dim), text);
  return true;
}

function nearest(roads: Roads, to: Vector3): { index: number; far: number } | undefined {
  let best: { index: number; far: number } | undefined;
  roads.at.forEach((p, index) => {
    const far = dist(p, to);
    if (!best || far < best.far) best = { index, far };
  });
  return best;
}

// ---- 길 찍기

export function isRecording(player: Player): boolean {
  return recording.has(player.id);
}

export function startRecording(player: Player): void {
  recording.set(player.id, { dim: player.dimension.id });
}

export function stopRecording(player: Player): number {
  recording.delete(player.id);
  return roadsOf(player.dimension.id).at.length;
}

export function clearRoads(player: Player): void {
  const dim = player.dimension.id;
  world.setDynamicProperty(key(dim), undefined);
  const version = roadsOf(dim).version + 1;
  loaded.set(dim, { at: [], next: [], version });
  for (const r of recording.values()) if (r.dim === dim) r.last = undefined;
}

function record(player: Player): void {
  const r = recording.get(player.id);
  if (!r) return;
  const dim = player.dimension.id;
  if (r.dim !== dim) {
    r.dim = dim;
    r.last = undefined;
  }
  const roads = roadsOf(dim);
  if (player.isOnGround) {
    const here = { x: Math.floor(player.location.x) + 0.5, y: Math.floor(player.location.y + 0.1), z: Math.floor(player.location.z) + 0.5 };
    const last = r.last === undefined ? undefined : roads.at[r.last];
    if (!last || dist(last, here) >= STEP) {
      const near = nearest(roads, here);
      let index: number;
      if (near && near.far <= JOIN) index = near.index;
      else {
        index = roads.at.push(here) - 1;
        roads.next.push([]);
      }
      if (last && r.last !== undefined && dist(last, here) <= JUMP) join(roads, r.last, index);
      r.last = index;
      roads.version++;
      if (!save(dim, roads)) {
        recording.delete(player.id);
        player.sendMessage("§c길이 너무 길어 더 저장할 수 없다. 여기까지만 쓴다.");
      }
    }
  }
}

// 찍는 사람에게는 둘레의 점을 보여 준다.
function showRoads(player: Player): void {
  if (!recording.has(player.id)) return;
  player.onScreenDisplay.setActionBar(`§6길 찍는 중 §f점 ${roadsOf(player.dimension.id).at.length}개`);
  for (const p of roadsOf(player.dimension.id).at) {
    if (dist(p, player.location) < 24) player.spawnParticle("minecraft:villager_happy", { x: p.x, y: p.y + 0.5, z: p.z });
  }
}

world.afterEvents.worldLoad.subscribe(() => {
  const each = (what: string, fn: (player: Player) => void) => () => {
    for (const player of world.getAllPlayers()) {
      try {
        fn(player);
      } catch (e) {
        report(what, e);
      }
    }
  };
  system.runInterval(each("길 찍기", record), 4);
  system.runInterval(each("길 보이기", showRoads), 20);
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => { recording.delete(playerId); });

// ---- 길 찾기

interface Field {
  far: number[];                 // 점마다 목표까지 남은 거리
  toward: (number | undefined)[]; // 점마다 목표 쪽 다음 점
}
const fields = new Map<string, Field>(); // 차원·길 판·목표 점이 같으면 다시 셈하지 않는다

function fieldTo(dim: string, roads: Roads, goal: number): Field {
  const id = `${dim}|${roads.version}|${goal}`;
  const have = fields.get(id);
  if (have) return have;
  const far = roads.at.map(() => Infinity);
  const toward: (number | undefined)[] = roads.at.map(() => undefined);
  far[goal] = 0;
  let queue = [goal];
  while (queue.length > 0) {
    const later = new Set<number>();
    for (const a of queue) {
      const pa = roads.at[a], fa = far[a];
      if (!pa || fa === undefined) continue;
      for (const b of roads.next[a] ?? []) {
        const pb = roads.at[b];
        if (!pb) continue;
        const total = fa + dist(pa, pb);
        if (total + 0.001 < (far[b] ?? Infinity)) {
          far[b] = total;
          toward[b] = a;
          later.add(b);
        }
      }
    }
    queue = [...later];
  }
  if (fields.size > 40) fields.clear();
  const field = { far, toward };
  fields.set(id, field);
  return field;
}

// from 에서 to 까지 지나갈 점들(to 포함). 쓸 만한 길이 없으면 곧장 간다.
export function route(dim: string, from: Vector3, to: Vector3): Vector3[] {
  const roads = roadsOf(dim);
  const straight = dist(from, to);
  const goal = nearest(roads, to);
  if (!goal || goal.far > REACH || straight < 4) return [to];
  const field = fieldTo(dim, roads, goal.index);
  // 가까운 점을 고르되, 비슷하게 가까우면 목표에 더 가까운 쪽(지나온 점으로 되돌아가지 않게)
  let start: number | undefined, best = Infinity;
  roads.at.forEach((p, i) => {
    const near = dist(p, from);
    const cost = near * 3 + (field.far[i] ?? Infinity);
    if (near < straight && cost < best) {
      best = cost;
      start = i;
    }
  });
  const points: Vector3[] = [];
  for (let i = start; i !== undefined; i = field.toward[i]) {
    const p = roads.at[i];
    if (p) points.push(p);
  }
  points.push(to);
  return points;
}
