// 쌓기틀: 모둠마다 4×4 틀 하나. 칸을 눌러 블록을 쌓고 빼서 문제(shapes.ts)에 맞는 모양을 만든 뒤 확인을 받는다.
// 게임 모드를 바꾸지 않는다. 누른 자리를 보고 스크립트가 블록을 놓으므로 모험 모드에서 빈손으로 할 수 있다.
// 틀 뒤쪽 벽은 앞에서 본 모양, 왼쪽 벽은 오른쪽 옆에서 본 모양, 오른쪽 바닥의 그림판은 위에서 본 모양이다.
// 틀 바닥에도 위에서 본 모양을 칠해 쌓을 자리를 알려 준다. 블록을 쌓으면 가려지므로 그림판을 따로 둔다.
import {
  BlockVolume, Direction, GameMode, system, world,
  type Dimension, type Entity, type Player, type Vector3,
} from "@minecraft/server";
import { ROBOT } from "./boards.js";
import { play } from "./camera.js";
import { NS, report } from "./core.js";
import { isBusy } from "./dialogue.js";
import { contribute } from "./fund.js";
import { borrows, facing, isFree, isLoaded, keepLand, lineUp, offsetIn, placing, restoreLand, ring, spotIn, type Frame, type Spot } from "./land.js";
import { isTeacher, openPlots, refuse } from "./plots.js";
import { popup } from "./popup.js";
import { howToStack } from "./press.js";
import { GRID, PUZZLES, countOf, heights, judge, viewsOf, type Heights, type Marks, type Puzzle } from "./shapes.js";
import { countTeams, nameOfTeam, teamOf } from "./teams.js";

const LABEL = `${NS}:label`;
const DIGIT = `${NS}:digit`;   // 바닥에 깔리는 수. 0 이면 보이지 않는다
const KEY = `${NS}:cubes`;

interface Site extends Spot {
  at: number;        // 지금 몇 번째 문제인가(0부터). 문제 수와 같으면 다 풀었다
  solved: number;    // 직접 푼 문제 수(교사가 넘겨 준 것은 빼고)
  miss: number[];    // 문제마다 틀린 횟수
  h: Heights;        // 지금 쌓은 모양
  said?: string;     // 로봇이 마지막으로 한 말. 모양을 바꾸면 지운다
  marks?: Marks;     // 마지막으로 확인했을 때 틀린 곳
}
interface Sites extends Frame {
  dim: string;
  list: Site[];
}

const WIDE = 15;     // 테두리를 포함한 한 변
const HIGH = 6;
const EDGE = "minecraft:gray_concrete", FLOOR = "minecraft:smooth_stone", AIR = "minecraft:air";
// 같은 색 블록이 이어지면 몇 개인지 셀 수 없으므로 두 색을 번갈아 쓴다.
type Two = readonly [string, string];
const BLANK: Two = ["minecraft:white_concrete", "minecraft:light_gray_concrete"];
const WANT: Two = ["minecraft:light_blue_concrete", "minecraft:cyan_concrete"];
const CUBE: Two = ["minecraft:yellow_concrete", "minecraft:orange_concrete"];
const FIXED: Two = ["minecraft:magenta_concrete", "minecraft:purple_concrete"];
const RIGHT: Two = ["minecraft:lime_concrete", "minecraft:green_concrete"];
const WRONG: Two = ["minecraft:red_concrete", "minecraft:red_concrete"];

// ---- 자리. 앞 왼쪽 모서리에서 오른쪽으로 u, 앞으로 v 번째 블록

type Tile = readonly [u: number, v: number];
const U0 = 5, V0 = 6;            // 틀이 시작되는 칸
const BACK = V0 + GRID + 1;      // 뒤쪽 벽
const LEFT = U0 - 2;             // 왼쪽 벽
const MAP = U0 + GRID + 1;       // 위에서 본 모양 그림판
const MIDU = U0 + GRID / 2, MIDV = V0 + GRID / 2; // 틀 한가운데(모서리 자리)
const tileOf = (n: number, from = U0): Tile => [from + (n % GRID), V0 + Math.floor(n / GRID)];
const HOME: Tile = [12, 4];

type Pad = "top" | "front" | "side" | "clear" | "check";
const PADS: Record<Pad, { tile: Tile; name: string; block: string }> = {
  top: { tile: [1, 2], name: "§f위에서\n보기", block: "minecraft:light_blue_concrete" },
  front: { tile: [3, 2], name: "§f앞에서\n보기", block: "minecraft:light_blue_concrete" },
  side: { tile: [5, 2], name: "§f옆에서\n보기", block: "minecraft:light_blue_concrete" },
  clear: { tile: [10, 2], name: "§f비우기", block: "minecraft:orange_concrete" },
  check: { tile: [12, 2], name: "§l§a다 했어요", block: "minecraft:lime_concrete" },
};
const PAD_LIST: Pad[] = ["top", "front", "side", "clear", "check"];

let loaded: Sites | null | undefined;

function current(): Sites | null {
  if (loaded === undefined) {
    const saved = world.getDynamicProperty(KEY);
    loaded = typeof saved === "string" ? (JSON.parse(saved) as Sites) : null;
  }
  return loaded;
}

function save(next: Sites | null): void {
  loaded = next;
  world.setDynamicProperty(KEY, next ? JSON.stringify(next) : undefined);
}

export const cubeCount = (): number => current()?.list.length ?? 0;
countTeams(cubeCount);
borrows(() => { const s = current(); return s ? s.list.map(({ x, z }) => ({ x, z, dim: s.dim, size: WIDE })) : []; });

const puzzleOf = (site: Site): Puzzle | undefined => PUZZLES[site.at];
const fixedOf = (site: Site): Heights => heights(puzzleOf(site)?.start);
const freshSite = ({ x, z }: Spot): Site =>
  ({ x, z, at: 0, solved: 0, miss: PUZZLES.map(() => 0), h: heights(PUZZLES[0]?.start) });
const ground = (s: Sites): Dimension => world.getDimension(s.dim);
const isHere = (s: Sites, site: Spot): boolean => isLoaded(ground(s), site, s.y, WIDE);
const mid = (s: Sites, site: Spot, [u, v]: Tile, high = 0): Vector3 => {
  const at = spotIn(s, site, WIDE, u + 0.5, v + 0.5);
  return { ...at, y: at.y + high };
};

// 바닥에서 low 층부터 high 층까지(바닥 블록이 0층) 한 가지 블록으로 채운다.
function fill(s: Sites, site: Spot, tile: Tile, low: number, high: number, block: string): void {
  if (high < low) return;
  const { x, z } = mid(s, site, tile), at = { x: Math.floor(x), z: Math.floor(z) };
  ground(s).fillBlocks(new BlockVolume({ ...at, y: s.y + low }, { ...at, y: s.y + high }), block);
}

function siteAt(dimension: Dimension, at: Vector3, margin = 0): number | undefined {
  const s = current();
  if (!s || dimension.id !== s.dim || at.y < s.y - 1 - margin || at.y >= s.y + 1 + HIGH + margin) return undefined;
  const i = s.list.findIndex((o) =>
    at.x >= o.x - margin && at.x < o.x + WIDE + margin && at.z >= o.z - margin && at.z < o.z + WIDE + margin);
  return i < 0 ? undefined : i;
}

// ---- 그리기

const LINE = [...Array(GRID).keys()];
const pick = (two: Two, sum: number): string => two[sum % 2 === 0 ? 0 : 1];
const none: Marks = { cells: [], front: [], side: [] };

// 벽과 바닥에 보일 모양. 다 푼 뒤에는 지금 쌓은 것을 그대로 비춘다.
function shown(site: Site) {
  const puzzle = puzzleOf(site);
  if (!puzzle) return viewsOf(site.h);
  if (puzzle.kind === "box") return viewsOf(heights(undefined));
  const views = viewsOf(heights(puzzle.shape));
  return puzzle.kind === "views" ? views : { ...views, front: LINE.map(() => 0), side: LINE.map(() => 0) };
}

function drawCell(s: Sites, site: Site, n: number): void {
  const tile = tileOf(n), sum = n % GRID + Math.floor(n / GRID);
  const h = site.h[n] ?? 0, fixed = fixedOf(site)[n] ?? 0, wrong = site.marks?.cells.includes(n);
  fill(s, site, tile, 0, 0, pick(wrong && h === 0 ? WRONG : shown(site).top[n] ? WANT : BLANK, sum));
  for (let k = 1; k <= h; k++) fill(s, site, tile, k, k, pick(wrong && k === h ? WRONG : k <= fixed ? FIXED : CUBE, sum + k));
  fill(s, site, tile, h + 1, GRID, AIR);
}

// 벽 한 줄. 틀렸으면 지금 모양과 어긋나는 층만 빨갛게 칠한다.
function drawLine(s: Sites, site: Site, n: number, wall: "front" | "side"): void {
  const want = shown(site)[wall][n] ?? 0, have = viewsOf(site.h)[wall][n] ?? 0;
  const tile: Tile = wall === "front" ? [U0 + n, BACK] : [LEFT, V0 + n];
  const bad = site.marks?.[wall].includes(n);
  for (let k = 1; k <= GRID; k++) {
    const off = bad && k > Math.min(want, have) && k <= Math.max(want, have);
    fill(s, site, tile, k, k, pick(off ? WRONG : k <= want ? WANT : BLANK, n + k));
  }
}

function drawAll(s: Sites, site: Site): void {
  const { top } = shown(site);
  site.h.forEach((_, n) => {
    drawCell(s, site, n);
    fill(s, site, tileOf(n, MAP), 0, 0, pick(site.marks?.cells.includes(n) ? WRONG : top[n] ? WANT : BLANK, n % GRID + Math.floor(n / GRID)));
  });
  for (const n of LINE) for (const wall of ["front", "side"] as const) drawLine(s, site, n, wall);
}

// ---- 틀에 있어야 하는 엔티티. 이름은 엔티티에 붙이는 태그이기도 하다.

interface Piece { tag: string; type: string; tile: Tile; high: number; name: string; digit?: number }

const titleOf = (site: Site, i: number): string =>
  `§l§6${nameOfTeam(i)}§r\n§f${puzzleOf(site) ? `문제 ${site.at + 1} / ${PUZZLES.length}` : "모두 풀었어요!"}`;

// 수를 적어 주는 문제에서 한 번이라도 쓰는 칸. 틀 바닥과 그림판에 하나씩 둔다.
const NUMBERED = [...new Set(PUZZLES.flatMap((p) => (p.kind === "numbers" ? heights(p.shape).flatMap((h, n) => (h ? [n] : [])) : [])))];

function pieces(site: Site, i: number): Piece[] {
  const puzzle = puzzleOf(site), wall = !puzzle || puzzle.kind === "views";
  const digits = puzzle?.kind === "numbers" ? heights(puzzle.shape) : undefined;
  return [
    { tag: "robot", type: ROBOT, tile: HOME, high: 0, name: "" },
    { tag: "talk", type: LABEL, tile: HOME, high: 1.5, name: site.said ? `§f${site.said}` : "" },
    { tag: "head", type: LABEL, tile: [12, 12], high: 3, name: titleOf(site, i) },
    { tag: "wfront", type: LABEL, tile: [MIDU - 0.5, BACK], high: GRID + 0.3, name: wall ? "§b앞에서 본 모양" : "" },
    { tag: "wside", type: LABEL, tile: [LEFT, MIDV - 0.5], high: GRID + 0.3, name: wall ? "§b옆에서 본 모양" : "" },
    { tag: "wtop", type: LABEL, tile: [MAP + GRID / 2 - 0.5, V0 + GRID], high: 0.6, name: wall ? "§b위에서 본 모양" : "" },
    ...PAD_LIST.map((pad): Piece => ({ tag: `pad_${pad}`, type: LABEL, tile: PADS[pad].tile, high: 1.3, name: PADS[pad].name })),
    ...NUMBERED.flatMap((n) => ([["digit", U0], ["map", MAP]] as const).map(([tag, from]): Piece => ({
      tag: `${tag}${n}`, type: DIGIT, tile: tileOf(n, from), high: 0, name: "", digit: digits?.[n] ?? 0,
    }))),
  ];
}

const own = (s: Sites, i: number): Entity[] => [ROBOT, LABEL, DIGIT].flatMap((type) => ground(s).getEntities({ type, tags: [`cube${i}`] }));

// 앞에 선 사람을 보게 한다.
const front = (s: Sites): { x: number; y: number } => ({ x: 0, y: (Math.atan2(s.fx, -s.fz) * 180) / Math.PI });

function dress(entity: Entity, piece: Piece): void {
  if (piece.type !== ROBOT && entity.nameTag !== piece.name) entity.nameTag = piece.name;
  if (piece.digit !== undefined && entity.getProperty(`${NS}:number`) !== piece.digit) entity.setProperty(`${NS}:number`, piece.digit);
}

function put(s: Sites, site: Site, i: number, piece: Piece): void {
  const entity = ground(s).spawnEntity(piece.type, mid(s, site, piece.tile, piece.high));
  entity.addTag(`cube${i}`);
  entity.addTag(piece.tag);
  entity.setRotation(front(s));
  dress(entity, piece);
}

function dressAll(s: Sites, i: number): void {
  const site = s.list[i];
  if (!site) return;
  const entities = own(s, i);
  for (const piece of pieces(site, i)) {
    const entity = entities.find((e) => e.hasTag(piece.tag));
    if (!entity) continue;
    dress(entity, piece);
    const at = mid(s, site, piece.tile, piece.high), { x, y, z } = entity.location;
    if (Math.hypot(at.x - x, at.y - y, at.z - z) > 0.1) entity.teleport(at, { rotation: front(s) });
  }
}

const box = (s: Sites, site: Spot, low: number, high: number, inset = 0): BlockVolume => new BlockVolume(
  { x: site.x + inset, y: s.y + low, z: site.z + inset },
  { x: site.x + WIDE - 1 - inset, y: s.y + high, z: site.z + WIDE - 1 - inset },
);

// 기록대로 모두 다시 그린다. 자리를 바꾼 새 판으로 고친 뒤에도 옛 모습이 남지 않게 먼저 비운다.
function lay(s: Sites, i: number): void {
  const site = s.list[i];
  if (!site) return;
  ground(s).fillBlocks(box(s, site, 1, HIGH), AIR);
  ground(s).fillBlocks(box(s, site, 0, 0, 1), FLOOR);
  for (const pad of PAD_LIST) fill(s, site, PADS[pad].tile, 1, 1, PADS[pad].block);
  drawAll(s, site);
  dressAll(s, i);
}

// ---- 만들고 치우기

const structure = (i: number): string => `mystructure:${NS}_cube${i}`;

// 놓지 못하면 까닭을 돌려준다.
export function buildCubes(player: Player, count: number): string | undefined {
  if (current()) return "쌓기틀이 이미 있다";
  const dimension = player.dimension;
  const list = lineUp(player, count, WIDE).map(freshSite);
  const s: Sites = { ...facing(player), dim: dimension.id, y: Math.floor(player.location.y) - 1, list };
  if (!list.every((site) => isHere(s, site))) return "앞쪽 땅을 아직 불러오지 않았다. 몇 걸음 나아가서 다시 한다";
  if (!isFree(s.dim, list, WIDE)) return "이미 만들어 둔 다른 자리와 겹친다. 다른 곳에서 다시 한다";
  list.forEach((site, i) => { const { from, to } = box(s, site, -1, HIGH); keepLand(structure(i), dimension, from, to); });
  save(s); // 이다음에 멈춰도 치울 수 있게 먼저 적는다
  list.forEach((site, i) => {
    dimension.fillBlocks(box(s, site, -1, -1), "minecraft:stone");
    ring(dimension, site, s.y, WIDE, EDGE);
    for (const piece of pieces(site, i)) put(s, site, i, piece);
    lay(s, i);
    laid.add(i);
  });
  return undefined;
}

// 원래 땅으로 되돌린다. 불러오지 않은 곳이 있으면 false
export function clearCubes(): boolean {
  const s = current();
  if (!s) return true;
  if (!s.list.every((site) => isHere(s, site))) return false;
  s.list.forEach((site, i) => {
    for (const entity of own(s, i)) entity.remove();
    restoreLand(structure(i), ground(s), { x: site.x, y: s.y - 1, z: site.z });
  });
  save(null);
  laid.clear();
  return true;
}

// ---- 교사 메뉴가 쓰는 것

export function cubeSummary(i: number): string {
  const site = current()?.list[i];
  if (!site) return "";
  const miss = site.miss.reduce((sum, n) => sum + n, 0);
  return `${puzzleOf(site) ? `문제 ${site.at + 1} / ${PUZZLES.length}` : "모두 마침"} · 틀린 횟수 ${miss}`;
}

export function cubeReport(i: number): string {
  const site = current()?.list[i];
  return PUZZLES.map((p, n) => `${n + 1}. ${p.text}\n   ${n < (site?.at ?? 0) ? "마침" : n === site?.at ? "푸는 중" : "아직"} · 틀린 횟수 ${site?.miss[n] ?? 0}`).join("\n");
}

export function moveCube(i: number, to: "next" | "start"): boolean {
  const s = current(), site = s?.list[i];
  if (!s || !site || busy.has(i)) return false;
  if (to === "start") s.list[i] = freshSite(site);
  else goNext(site);
  save(s);
  laid.delete(i); // 가까이에 있을 때 다시 그린다
  return true;
}

export function cubeFront(i: number): Vector3 | undefined {
  const s = current(), site = s?.list[i];
  return s && site ? spotIn(s, site, WIDE, WIDE / 2, -1.5) : undefined;
}

function goNext(site: Site): void {
  site.at = Math.min(site.at + 1, PUZZLES.length);
  site.h = heights(puzzleOf(site)?.start);
  delete site.said;
  delete site.marks;
}

// ---- 학생에게 보이는 글

const notes = new Map<string, { text: string; until: number }>(); // 잠깐 보일 글

function say(player: Player, text: string, seconds = 3): void {
  notes.set(player.id, { text, until: system.currentTick + seconds * 20 });
  player.onScreenDisplay.setActionBar(text);
}

// 틀 앞에 서 있으면 지금 문제(또는 도움말)
export function cubeText(player: Player): string | undefined {
  const note = notes.get(player.id);
  if (note && note.until > system.currentTick) return note.text;
  notes.delete(player.id);
  const i = siteAt(player.dimension, player.location, 3), team = teamOf(player);
  const site = i === undefined ? undefined : current()?.list[i];
  if (i === undefined || !site || (team !== undefined && team !== i && !isTeacher(player))) return undefined;
  if (busy.has(i)) return "§a맞았어요!";
  const puzzle = puzzleOf(site);
  return puzzle
    ? `§6문제 ${site.at + 1}/${PUZZLES.length} §f${puzzle.text}\n§7${howToStack(player)}`
    : "§a모두 풀었어요! §f마음대로 쌓으면 벽과 바닥에 본 모양이 나타나요";
}

const waiting = (player: Player, i: number): boolean => {
  const site = current()?.list[i], team = teamOf(player);
  return site !== undefined && puzzleOf(site) !== undefined && (team === undefined || team === i);
};

export function cubeGoal(player: Player): string | undefined {
  const team = teamOf(player);
  return current()?.list.some((_, i) => waiting(player, i)) ? `§6${team === undefined ? "" : `${nameOfTeam(team)} `}쌓기틀로 가기` : undefined;
}

export function cubeTarget(player: Player): Entity | undefined {
  if (!current()) return undefined;
  return player.dimension.getEntities({ type: ROBOT, location: player.location, maxDistance: 64, closest: 24 })
    .find((robot) => current()?.list.some((_, i) => robot.hasTag(`cube${i}`) && waiting(player, i)));
}

// ---- 누르기

type Press = { pad: Pad } | { cell: number; add: boolean };
const busy = new Set<number>();  // 맞힌 뒤 다음 문제로 넘어가는 중인 틀
const TWICE = 12;                          // 한 번 누른 것이 두 번 들어오는 기기가 있어, 이보다 빨리 다시 온 단추는 버린다
const again = new Map<number, number>();   // 비우기를 한 번 누른 때
const checked = new Map<number, number>(); // 마지막으로 확인한 때

function press(player: Player, i: number, what: Press): void {
  const s = current(), site = s?.list[i];
  if (!s || !site || busy.has(i) || isBusy(player)) return;
  const no = refuse(player, i, "쌓기틀");
  if (no) return say(player, no);
  if ("cell" in what) return stack(s, site, i, what.cell, what.add, player);
  switch (what.pad) {
    case "clear": return clear(s, site, i, player);
    case "check": return check(s, site, i, player);
    default: void look(s, site, what.pad, player); // 오류는 play 가 알린다
  }
}

// 모양이 바뀌면 지난번에 틀린 표시와 로봇의 말을 지운다.
function change(s: Sites, site: Site, i: number, cells: number[]): void {
  const marked = site.marks !== undefined || site.said !== undefined;
  delete site.marks;
  delete site.said;
  save(s);
  again.delete(i);
  if (marked) dressAll(s, i);
  if (marked || !puzzleOf(site)) return drawAll(s, site);
  for (const n of cells) drawCell(s, site, n);
}

// 맨 위까지 찬 칸을 한 번 더 누르면 그 칸이 비워진다. 빼는 단추가 안 듣는 기기에서도 어떤 모양이든 만들 수 있다.
function stack(s: Sites, site: Site, i: number, n: number, add: boolean, player: Player): void {
  const h = site.h[n] ?? 0, fixed = fixedOf(site)[n] ?? 0;
  if (!add && h === 0) return;
  if (!add && h === fixed) return say(player, "§e보라색 블록은 뺄 수 없어요");
  const next = !add ? h - 1 : h < GRID ? h + 1 : fixed;
  if (next > h && standsIn(s, site, n)) return say(player, "§e그 칸에 사람이 서 있어요");
  site.h[n] = next;
  change(s, site, i, [n]);
  player.playSound(next > h ? "random.pop" : "random.click");
}

function standsIn(s: Sites, site: Site, n: number): boolean {
  const { x, z } = mid(s, site, tileOf(n));
  return world.getAllPlayers().some((p) => p.dimension.id === s.dim && Math.abs(p.location.x - x) < 0.8 && Math.abs(p.location.z - z) < 0.8
    && p.location.y < s.y + 2 + (site.h[n] ?? 0) && p.location.y >= s.y);
}

function clear(s: Sites, site: Site, i: number, player: Player): void {
  const since = system.currentTick - (again.get(i) ?? -99);
  if (since < TWICE) return;
  if (since > 80) {
    again.set(i, system.currentTick);
    return say(player, "§e한 번 더 누르면 쌓은 것을 모두 비워요", 4);
  }
  site.h = fixedOf(site);
  change(s, site, i, LINE.flatMap((v) => LINE.map((u) => v * GRID + u)));
  player.playSound("random.click");
}

// 그쪽에서 본 모습을 그 사람 화면에만 잠깐 보여 준다.
function look(s: Sites, site: Site, side: "top" | "front" | "side", player: Player): Promise<void> {
  const from = (u: number, v: number, high: number): Vector3 => {
    const at = spotIn(s, site, WIDE, u, v);
    return { ...at, y: at.y + high };
  };
  const middle = GRID / 2, far = 9;
  const shot = {
    top: { from: from(MIDU, MIDV - 0.3, GRID + far), look: from(MIDU, MIDV, 0), text: "§b위에서 본 모습" },
    front: { from: from(MIDU, MIDV - far, middle), look: from(MIDU, MIDV, middle), text: "§b앞에서 본 모습" },
    side: { from: from(MIDU + far, MIDV, middle), look: from(MIDU, MIDV, middle), text: "§b옆에서 본 모습" },
  }[side];
  return play(player, [{ ...shot, seconds: 3, ease: 0.6 }]);
}

function check(s: Sites, site: Site, i: number, player: Player): void {
  const puzzle = puzzleOf(site);
  if (!puzzle) return say(player, "§a모두 풀었어요! §f마음대로 쌓아 봐요");
  if (system.currentTick - (checked.get(i) ?? -99) < TWICE) return;
  if (site.said !== undefined) return say(player, "§e아까 확인한 모양 그대로예요. §f고친 뒤에 눌러요");
  if (countOf(site.h) === countOf(fixedOf(site))) return say(player, "§e아직 쌓은 블록이 없어요");
  const verdict = judge(puzzle, site.h), team = members(s, i, player);
  checked.set(i, system.currentTick);
  if (!verdict.right) {
    site.miss[site.at] = (site.miss[site.at] ?? 0) + 1;
    site.said = verdict.say;
    site.marks = verdict.marks;
    save(s);
    drawAll(s, site);
    dressAll(s, i);
    for (const p of team) {
      p.playSound("note.bass");
      say(p, `§e${verdict.say.replace("\n", " ")}\n§f${puzzle.hint}`, 8);
    }
    return;
  }
  busy.add(i);
  finish(s, site, i, team)
    .catch((e: unknown) => report("쌓기틀", e))
    .finally(() => {
      busy.delete(i);
      laid.delete(i); // 도중에 멈추었더라도 기록대로 다시 그린다
    });
}

async function finish(s: Sites, site: Site, i: number, team: Player[]): Promise<void> {
  const built = site.h;
  built.forEach((h, n) => { // 맞은 모양을 잠깐 초록으로 보여 준다
    for (let k = 1; k <= h; k++) fill(s, site, tileOf(n), k, k, pick(RIGHT, n + Math.floor(n / GRID) + k));
  });
  const count = countOf(built);
  goNext(site); // 도중에 월드를 닫아도 푼 것이 남게 먼저 적는다
  site.solved++;
  save(s);
  const done = !puzzleOf(site);
  for (const p of team) {
    p.playSound(done ? "random.levelup" : "random.orb");
    popup(p, done ? "쌓기틀 완성!" : "맞았어요!", `블록 ${count}개 · 푼 문제 ${site.at} / ${PUZZLES.length}`);
  }
  if (done) world.sendMessage(`§a${nameOfTeam(i)}이 쌓기 문제를 모두 풀었다!`);
  const reached = contribute(world, site.solved, `_cube${i}`);
  await system.waitTicks(70);
  if (current() === s && isHere(s, site)) lay(s, i);
  if (reached) openPlots();
}

// 누른 사람과, 같은 모둠이면서 틀 가까이에 있는 사람
function members(s: Sites, i: number, player: Player): Player[] {
  return world.getAllPlayers().filter((p) =>
    p.id === player.id || (teamOf(p) === i && p.dimension.id === s.dim && siteAt(p.dimension, p.location, 8) === i));
}

// ---- 누른 자리 알아내기

const cellAt = (s: Sites, site: Site, at: Vector3): number | undefined => {
  const { u, v } = offsetIn(s, site, WIDE, { x: Math.floor(at.x) + 0.5, z: Math.floor(at.z) + 0.5 });
  const [a, b] = [Math.floor(u) - U0, Math.floor(v) - V0];
  return a >= 0 && a < GRID && b >= 0 && b < GRID && at.y >= s.y && at.y <= s.y + GRID ? b * GRID + a : undefined;
};

const padAt = (s: Sites, site: Site, at: Vector3): Pad | undefined => {
  const { u, v } = offsetIn(s, site, WIDE, { x: Math.floor(at.x) + 0.5, z: Math.floor(at.z) + 0.5 });
  return at.y > s.y + 1 ? undefined : PAD_LIST.find((pad) => PADS[pad].tile[0] === Math.floor(u) && PADS[pad].tile[1] === Math.floor(v));
};

// beside 는 누른 면에 맞닿은 자리. 블록의 옆면을 누르면 옆 칸에 쌓인다. 옆이 틀 밖이면 누른 칸에 쌓는다.
function tryPress(player: Player, at: Vector3, add: boolean, beside = at): void {
  try {
    const s = current(), i = player.isValid ? siteAt(player.dimension, at) : undefined, site = i === undefined ? undefined : s?.list[i];
    if (!s || i === undefined || !site || system.currentTick - (pressed.get(player.id) ?? -99) < 4) return;
    const cell = cellAt(s, site, at), pad = padAt(s, site, at);
    if (cell === undefined && !pad) return;
    pressed.set(player.id, system.currentTick);
    press(player, i, pad ? { pad } : { cell: (add ? cellAt(s, site, beside) : undefined) ?? cell ?? 0, add });
  } catch (e) {
    report("쌓기틀 누르기", e);
  }
}
const pressed = new Map<string, number>(); // 한 번 누른 것이 두 번으로 세이지 않게

world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  const { player, block, blockFace } = ev, at = { ...block.location }, next = placing(block, blockFace);
  const on = siteAt(player.dimension, at) !== undefined;
  if (!on && siteAt(player.dimension, next) === undefined) return;
  ev.cancel = true;
  const beside = blockFace === Direction.Up || blockFace === Direction.Down ? at : next;
  if (on && ev.isFirstEvent) system.run(() => tryPress(player, at, true, beside));
});
world.afterEvents.entityHitBlock.subscribe(({ damagingEntity, hitBlock }) => {
  const player = world.getAllPlayers().find((p) => p.id === damagingEntity.id);
  if (player) tryPress(player, hitBlock.location, false);
});
world.beforeEvents.playerBreakBlock.subscribe((ev) => {
  const { player } = ev, at = { ...ev.block.location };
  if (siteAt(player.dimension, at) === undefined) return;
  ev.cancel = true;
  if (player.getGameMode() === GameMode.Creative) system.run(() => tryPress(player, at, false)); // 크리에이티브는 치는 순간 부서진다
});
// 로봇을 누르면 확인을 받고, 바닥의 수를 누르면 그 칸에 쌓는다.
function touch(player: Player, target: Entity, add: boolean): void {
  if (!target.isValid) return;
  const { x, y, z } = target.location;
  if (target.typeId === DIGIT) return tryPress(player, { x: Math.floor(x), y: Math.round(y) - 1, z: Math.floor(z) }, add);
  const i = siteAt(target.dimension, target.location);
  if (i === undefined || system.currentTick - (pressed.get(player.id) ?? -99) < 8) return;
  pressed.set(player.id, system.currentTick);
  try {
    press(player, i, { pad: "check" });
  } catch (e) {
    report("쌓기틀 로봇", e);
  }
}
const isOurs = (entity: Entity): boolean => entity.typeId === DIGIT || (entity.typeId === ROBOT && siteAt(entity.dimension, entity.location) !== undefined);
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  const { player, target } = ev;
  if (!isOurs(target)) return;
  ev.cancel = true;
  system.run(() => touch(player, target, true));
});
world.afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
  const player = world.getAllPlayers().find((p) => p.id === damagingEntity.id);
  if (player && hitEntity.isValid && isOurs(hitEntity)) touch(player, hitEntity, false);
});

// ---- 스스로 고치기: 2초마다 기록과 실제 모습을 맞춘다. 사라진 것은 다시 세우고, 여럿이면 하나만 남긴다.

const laid = new Set<number>();              // 이번에 월드를 연 뒤로 한 번이라도 그린 틀
const missing = new Map<string, number>();   // 안 보인 횟수. 지형보다 엔티티가 늦게 불러와질 수 있어 바로 세우지 않는다

function repair(s: Sites, i: number): void {
  const site = s.list[i];
  if (!site || busy.has(i) || !isHere(s, site)) return;
  const entities = own(s, i), all = pieces(site, i);
  for (const entity of entities) if (!all.some((piece) => entity.hasTag(piece.tag))) entity.remove(); // 문제 표를 바꿔 쓰지 않게 된 것
  for (const piece of all) {
    const key = `${i}:${piece.tag}`;
    const [found, ...extra] = entities.filter((entity) => entity.hasTag(piece.tag));
    for (const entity of extra) entity.remove();
    const times = found ? 0 : (missing.get(key) ?? 0) + 1;
    missing.set(key, times);
    if (times < 3) continue;
    missing.delete(key);
    put(s, site, i, piece);
  }
  if (laid.has(i)) return;
  lay(s, i);
  laid.add(i);
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    try {
      const s = current();
      s?.list.forEach((_, i) => repair(s, i));
    } catch (e) {
      report("쌓기틀 살피기", e);
    }
  }, 40);
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  notes.delete(playerId);
  pressed.delete(playerId);
});
