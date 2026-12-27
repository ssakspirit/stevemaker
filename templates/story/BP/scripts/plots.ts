// 모둠 터: 열린 우리 모둠 터 안에서만 블록을 놓고 부순다. 테두리 색이 상태다(빨강 닫힘, 초록 열림, 노랑 다 지음).
// 터에 들어온 학생은 크리에이티브가 되고, 나가면 원래 게임 모드로 돌아온다.
// 스스로 크리에이티브인 사람(교사)은 건드리지 않는다.
import {
  BlockVolume, GameMode, system, world,
  type Dimension, type Entity, type Player, type Vector3,
} from "@minecraft/server";
import { NS, report } from "./core.js";
import { dialogue } from "./dialogue.js";
import { goal, score } from "./fund.js";
import { borrows, facing, isFree, isLoaded, keepLand, lineUp, placing, restoreLand, ring } from "./land.js";
import { countTeams, nameOfTeam, setTeam, teamOf } from "./teams.js";

export const POST = `${NS}:post`;

type State = "closed" | "open" | "done";
interface Plot {
  x: number;     // 테두리를 포함한 왼쪽 앞 모서리
  z: number;
  state: State;
}
interface Plots {
  dim: string;
  y: number;     // 바닥 블록 높이
  size: number;  // 테두리를 포함한 한 변
  list: Plot[];
}

const KEY = `${NS}:plots`;
const MODE = `${NS}:mode`;  // 터에 들어오기 전의 게임 모드
const HIGH = 12;            // 바닥 위로 지을 수 있는 높이
const RING: Record<State, string> = { closed: "minecraft:red_concrete", open: "minecraft:lime_concrete", done: "minecraft:yellow_concrete" };
const LABEL: Record<State, string> = { closed: "닫힘", open: "짓는 중", done: "다 지음" };
const BANNED = /tnt|lava|bucket|flint_and_steel|fire_charge|spawn_egg|ender_pearl|command|deny|allow|barrier/;

let loaded: Plots | null | undefined; // null 이면 터가 없다

function current(): Plots | null {
  if (loaded === undefined) {
    const saved = world.getDynamicProperty(KEY);
    loaded = typeof saved === "string" ? (JSON.parse(saved) as Plots) : null;
  }
  return loaded;
}

function save(next: Plots | null): void {
  loaded = next;
  world.setDynamicProperty(KEY, next ? JSON.stringify(next) : undefined);
}

export const plotCount = (): number => current()?.list.length ?? 0;
countTeams(plotCount);
borrows(() => { const p = current(); return p ? p.list.map(({ x, z }) => ({ x, z, dim: p.dim, size: p.size })) : []; });

// ---- 할 일

// 이 학생이 지금 할 일. 터가 없거나 다 지었으면 undefined
export function plotGoal(player: Player): string | undefined {
  const plots = current();
  if (!plots) return undefined;
  const team = teamOf(player);
  const mine = team === undefined ? undefined : plots.list[team];
  if (mine?.state === "done") return undefined;
  if (mine ? mine.state === "open" : plots.list.some((p) => p.state === "open")) {
    return granted.has(player.id) ? `§6${team === undefined ? "" : nameOfTeam(team)} 터 §f여기 안에서만 지을 수 있어요` : "§6모둠 터로 가기";
  }
  return `§6모둠 터 열기 §f학급 점수 ${score()} / ${goal()}`;
}

// 안내할 푯말: 열려 있는 우리 모둠 터
export function plotTarget(player: Player): Entity | undefined {
  const plots = current();
  const team = teamOf(player);
  if (!plots || granted.has(player.id)) return undefined;
  return player.dimension
    .getEntities({ type: POST, location: player.location, maxDistance: 64, closest: 10 })
    .find((post) => {
      const i = plotOf(post);
      return i !== undefined && plots.list[i]?.state === "open" && (team === undefined || team === i);
    });
}

// ---- 푯말

function plotOf(post: Entity): number | undefined {
  const i = current()?.list.findIndex((_, n) => post.hasTag(`plot${n}`)) ?? -1;
  return i < 0 ? undefined : i;
}

export function postName(post: Entity): string | undefined {
  const i = plotOf(post);
  const plot = i === undefined ? undefined : current()?.list[i];
  return i === undefined || !plot ? undefined : `${nameOfTeam(i)} 터 · ${LABEL[plot.state]}`;
}

type SceneId = "closed" | "build" | "sure" | "other" | "done";

dialogue<SceneId>({
  name: "plot",
  npc: POST,
  start: (player, post) => {
    const i = plotOf(post);
    const state = i === undefined ? undefined : current()?.list[i]?.state;
    if (state !== "open") return state ?? "closed";
    const team = teamOf(player);
    return team === undefined || team === i ? "build" : "other";
  },
  enter: {},
  links: {
    finish: (player) => {
      const team = teamOf(player);
      if (team === undefined || current()?.list[team]?.state !== "open") return "other";
      setState(team, "done");
      world.sendMessage(`§a${nameOfTeam(team)}이 작품을 다 지었다! 구경하러 가 보자.`);
      for (const p of world.getAllPlayers()) p.playSound("random.levelup");
      return "done";
    },
  },
});

// ---- 만들고 치우기

const structure = (i: number): string => `mystructure:${NS}_plot${i}`;

function corners(plots: Plots, i: number, low: number, high: number, inset = 0): [Vector3, Vector3] {
  const plot = plots.list[i];
  if (!plot) throw new Error(`${i}번 터가 없다`);
  const last = plots.size - 1 - inset;
  return [
    { x: plot.x + inset, y: plots.y + low, z: plot.z + inset },
    { x: plot.x + last, y: plots.y + high, z: plot.z + last },
  ];
}

function paintRing(plots: Plots, i: number): void {
  const plot = plots.list[i];
  if (plot) ring(world.getDimension(plots.dim), plot, plots.y, plots.size, RING[plot.state]);
}

// 모든 터가 불러온 지형 안에 있는가
function ready(plots: Plots): boolean {
  const dimension = world.getDimension(plots.dim);
  return plots.list.every((plot) => isLoaded(dimension, plot, plots.y, plots.size));
}

// 보는 쪽 앞에 놓는다. 땅은 저장해 두고 평평하게 고른다. 놓지 못하면 까닭을 돌려준다.
export function buildPlots(player: Player, count: number, inner: number): string | undefined {
  if (current()) return "모둠 터가 이미 있다";
  const size = inner + 2;
  const { fx, fz } = facing(player);
  const alongX = fz !== 0, front = fx + fz; // 앞이 z 쪽이면 터를 x 쪽으로 늘어놓는다
  const list = lineUp(player, count, size).map((spot): Plot => ({ ...spot, state: "closed" }));
  const plots: Plots = { dim: player.dimension.id, y: Math.floor(player.location.y) - 1, size, list };
  if (!ready(plots)) return "앞쪽 땅을 아직 불러오지 않았다. 몇 걸음 나아가서 다시 한다";
  if (!isFree(plots.dim, list, size)) return "이미 만들어 둔 다른 자리와 겹친다. 다른 곳에서 다시 한다";

  const dimension = player.dimension;
  for (let i = 0; i < count; i++) {
    keepLand(structure(i), dimension, ...corners(plots, i, -1, HIGH));
  }
  save(plots); // 이다음에 멈춰도 치울 수 있게 먼저 적는다
  list.forEach((plot, i) => {
    dimension.fillBlocks(new BlockVolume(...corners(plots, i, 1, HIGH)), "minecraft:air");
    dimension.fillBlocks(new BlockVolume(...corners(plots, i, -1, -1)), "minecraft:dirt");
    dimension.fillBlocks(new BlockVolume(...corners(plots, i, 0, 0)), "minecraft:grass_block");
    paintRing(plots, i);
    // 푯말은 교사 쪽 테두리 가운데
    const middle = size / 2, near = front > 0 ? 0.5 : size - 0.5;
    const post = dimension.spawnEntity(POST, {
      x: plot.x + (alongX ? middle : near), y: plots.y + 1, z: plot.z + (alongX ? near : middle),
    });
    post.addTag(`plot${i}`);
    post.setRotation({ x: 0, y: (Math.atan2(alongX ? 0 : front, alongX ? -front : 0) * 180) / Math.PI });
  });
  return undefined;
}

// 학생 작품까지 치우고 원래 땅으로 되돌린다. 불러오지 않은 곳이 있으면 false
export function clearPlots(): boolean {
  const plots = current();
  if (!plots) return true;
  if (!ready(plots)) return false;
  const dimension = world.getDimension(plots.dim);
  for (const post of dimension.getEntities({ type: POST })) post.remove();
  plots.list.forEach((_, i) => restoreLand(structure(i), dimension, corners(plots, i, -1, 0)[0]));
  save(null);
  return true;
}

function setState(i: number, state: State): void {
  const plots = current();
  const plot = plots?.list[i];
  if (!plots || !plot) return;
  plot.state = state;
  save(plots);
  try {
    paintRing(plots, i);
  } catch (e) {
    report("모둠 터 테두리", e); // 멀어서 불러오지 않은 곳이면 색만 바뀌지 않는다
  }
}

export function openPlots(): void {
  current()?.list.forEach((plot, i) => { if (plot.state !== "open") setState(i, "open"); });
  if (plotCount() === 0) return;
  for (const player of world.getAllPlayers()) {
    player.onScreenDisplay.setTitle("§a모둠 터가 열렸다!", { subtitle: "§f우리 모둠 터에서 함께 지어 보자", fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 10 });
    player.playSound("random.levelup");
  }
}

export function closePlots(): void {
  current()?.list.forEach((plot, i) => { if (plot.state === "open") setState(i, "closed"); });
}

// ---- 짓기

const granted = new Set<string>(); // 지금 터 안이라 크리에이티브가 된 사람

// 스스로 크리에이티브인 사람. 터에 들어와 잠깐 크리에이티브가 된 학생은 아니다.
export const isTeacher = (player: Player): boolean =>
  player.getGameMode() === GameMode.Creative && player.getDynamicProperty(MODE) === undefined;

// i 번째 모둠 것을 써도 되는가. 모둠이 없으면 그 모둠에 넣는다. 남의 모둠 것이면 까닭을 돌려준다.
export function refuse(player: Player, i: number, what: string): string | undefined {
  if (isTeacher(player)) return undefined;
  const team = teamOf(player);
  if (team === undefined) {
    setTeam(player, i);
    player.sendMessage(`§a${nameOfTeam(i)}이 되었다.`);
  }
  return team === undefined || team === i ? undefined : `§c${nameOfTeam(i)} ${what}이에요. 우리는 ${nameOfTeam(team)}이에요`;
}

// 그 자리가 몇 번째 터인가(테두리 포함)
function plotAt(dimension: Dimension, at: Vector3): number | undefined {
  const plots = current();
  if (!plots || dimension.id !== plots.dim) return undefined;
  const x = Math.floor(at.x), y = Math.floor(at.y), z = Math.floor(at.z);
  if (y < plots.y - 1 || y > plots.y + HIGH) return undefined;
  const i = plots.list.findIndex((p) => x >= p.x && x < p.x + plots.size && z >= p.z && z < p.z + plots.size);
  return i < 0 ? undefined : i;
}

function leave(player: Player): void {
  granted.delete(player.id);
  const saved = player.getDynamicProperty(MODE);
  if (saved === undefined) return;
  player.setGameMode(Object.values(GameMode).find((m) => m === saved) ?? GameMode.Adventure);
  player.setDynamicProperty(MODE, undefined);
  if (!player.isOnGround) player.addEffect("slow_falling", 200, { showParticles: false }); // 날다가 떨어져 다치지 않게
}

function check(player: Player): void {
  const mode = player.getGameMode();
  const inside = player.getDynamicProperty(MODE) !== undefined;
  if (!inside && (mode === GameMode.Creative || mode === GameMode.Spectator)) return;
  const i = plotAt(player.dimension, player.location);
  const open = i !== undefined && current()?.list[i]?.state === "open";
  if (open && teamOf(player) === undefined) {
    setTeam(player, i);
    player.sendMessage(`§a${nameOfTeam(i)}이 되었다.`);
  }
  if (!open || teamOf(player) !== i) {
    if (inside) leave(player);
    return;
  }
  granted.add(player.id);
  if (inside) return;
  player.setDynamicProperty(MODE, mode);
  player.setGameMode(GameMode.Creative);
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try {
        check(player);
      } catch (e) {
        report("모둠 터", e);
      }
    }
  }, 5);
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => { granted.delete(playerId); });

// 이 사람이 그 칸을 바꾸면 안 되는가. 터 밖에서 원래 할 수 있던 일은 막지 않는다.
function forbidden(player: Player, cell: Vector3): boolean {
  const plots = current();
  if (!plots) return false;
  const building = granted.has(player.id);
  if (!building && player.getGameMode() === GameMode.Creative) return false; // 교사
  const i = plotAt(player.dimension, cell);
  if (i === undefined) return building;
  const plot = plots.list[i];
  const last = plots.size - 1;
  return !(building && plot && teamOf(player) === i && cell.y > plots.y
    && cell.x > plot.x && cell.x < plot.x + last && cell.z > plot.z && cell.z < plot.z + last);
}

world.beforeEvents.playerBreakBlock.subscribe((ev) => {
  if (forbidden(ev.player, ev.block.location)) ev.cancel = true;
});
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (!ev.itemStack) return; // 빈손으로 문을 여는 것 등은 그대로 둔다
  if (forbidden(ev.player, placing(ev.block, ev.blockFace)) || (granted.has(ev.player.id) && BANNED.test(ev.itemStack.typeId))) ev.cancel = true;
});
