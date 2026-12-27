// 문제판: 모둠마다 하나. 칸을 누르면 로봇이 가로, 세로 차례로 굴러간다. 맞으면 다음 문제로, 틀리면 도움말을 보고 제자리로 돌아온다.
// 문제는 problems.ts 의 표에 있다. 푼 문제 수만큼 학급 점수에 보탠다.
import {
  BlockVolume, system, world,
  type Dimension, type Entity, type Player, type Vector3,
} from "@minecraft/server";
import { NS, report } from "./core.js";
import { contribute, goal, score } from "./fund.js";
import { borrows, facing, isFree, isLoaded, keepLand, lineUp, placing, restoreLand, ring, type Spot } from "./land.js";
import { isTeacher, openPlots } from "./plots.js";
import { popup } from "./popup.js";
import { PROBLEMS, SIZE, type Cell, type Problem } from "./problems.js";
import { countTeams, nameOfTeam, setTeam, teamOf } from "./teams.js";

export const ROBOT = `${NS}:robot`;
const RIM = `${NS}:rim`;    // 테두리에 깔리는 숫자
const BAR = `${NS}:bar`;    // 화면 위 학급 점수 막대. 눈에 보이지 않는 엔티티의 체력이다

interface Board extends Spot {
  at: number;        // 지금 몇 번째 문제인가(0부터). 문제 수와 같으면 다 풀었다
  solved: number;    // 직접 푼 문제 수(교사가 넘겨 준 것은 빼고)
  miss: number[];    // 문제마다 틀린 횟수
}
interface Boards {
  dim: string;
  y: number;         // 바닥 블록 높이
  fx: number;        // 만들 때 교사가 보던 쪽. 이쪽이 문제판의 위다
  fz: number;
  list: Board[];
}

const KEY = `${NS}:boards`;
const TILE = 2;                    // 한 칸은 블록 2×2
const WIDE = SIZE * TILE + 2;      // 테두리를 포함한 한 변
const HIGH = 5;                    // 문제판 위로 비워 두는 높이
const LIGHT = "minecraft:white_concrete", DARK = "minecraft:light_gray_concrete";
const YELLOW = "minecraft:yellow_concrete", TRAIL = "minecraft:light_blue_concrete";
const RIGHT = "minecraft:lime_concrete", WRONG = "minecraft:red_concrete", EDGE = "minecraft:gray_concrete";

let loaded: Boards | null | undefined;

function current(): Boards | null {
  if (loaded === undefined) {
    const saved = world.getDynamicProperty(KEY);
    loaded = typeof saved === "string" ? (JSON.parse(saved) as Boards) : null;
  }
  return loaded;
}

function save(next: Boards | null): void {
  loaded = next;
  world.setDynamicProperty(KEY, next ? JSON.stringify(next) : undefined);
}

export const boardCount = (): number => current()?.list.length ?? 0;
countTeams(boardCount);
borrows(() => { const b = current(); return b ? b.list.map(({ x, z }) => ({ x, z, dim: b.dim, size: WIDE })) : []; });

const freshBoard = (spot: Spot): Board => ({ x: spot.x, z: spot.z, at: 0, solved: 0, miss: PROBLEMS.map(() => 0) });
const isDone = (board: Board): boolean => board.at >= PROBLEMS.length;
const same = (a: Cell, b: Cell): boolean => a[0] === b[0] && a[1] === b[1];

// ---- 자리 계산. 문제판 앞 왼쪽 모서리에서 오른쪽으로 u, 위쪽으로 v 칸

// 오른쪽 방향은 위쪽 방향을 오른쪽으로 돌린 것이다.
const axes = (b: Boards): { rx: number; rz: number } => ({ rx: 0 - b.fz, rz: b.fx });

function corner(b: Boards, board: Spot): { x: number; z: number } {
  const { rx, rz } = axes(b);
  return { x: board.x + (rx + b.fx < 0 ? WIDE : 0), z: board.z + (rz + b.fz < 0 ? WIDE : 0) };
}

function spotAt(b: Boards, board: Spot, u: number, v: number): Vector3 {
  const { rx, rz } = axes(b), c = corner(b, board);
  return { x: c.x + rx * u + b.fx * v, y: b.y + 1, z: c.z + rz * u + b.fz * v };
}

const center = (b: Boards, board: Spot, [across, up]: Cell): Vector3 => spotAt(b, board, across * TILE, up * TILE);

function cellAt(b: Boards, board: Spot, block: Vector3): Cell | undefined {
  const { rx, rz } = axes(b), c = corner(b, board);
  const dx = block.x + 0.5 - c.x, dz = block.z + 0.5 - c.z;
  const cell: Cell = [Math.floor((dx * rx + dz * rz - 1) / TILE) + 1, Math.floor((dx * b.fx + dz * b.fz - 1) / TILE) + 1];
  return cell.every((n) => n >= 1 && n <= SIZE) ? cell : undefined;
}

const yawOf = (dx: number, dz: number): number => (Math.atan2(-dx, dz) * 180) / Math.PI;

// 그 자리를 품은 문제판. margin 만큼 둘레까지 본다.
function boardAt(dimension: Dimension, at: Vector3, margin = 0): number | undefined {
  const b = current();
  if (!b || dimension.id !== b.dim || at.y < b.y - 1 - margin || at.y >= b.y + 1 + HIGH + margin) return undefined;
  const i = b.list.findIndex((o) =>
    at.x >= o.x - margin && at.x < o.x + WIDE + margin && at.z >= o.z - margin && at.z < o.z + WIDE + margin);
  return i < 0 ? undefined : i;
}

// ---- 그리기

function paint(b: Boards, board: Spot, cell: Cell, block: string): void {
  const { x, z } = center(b, board, cell);
  world.getDimension(b.dim).fillBlocks(new BlockVolume({ x: x - 1, y: b.y, z: z - 1 }, { x, y: b.y, z }), block);
}

// 지금 문제의 처음 모습으로 되돌린다.
function lay(b: Boards, i: number): void {
  const board = b.list[i];
  if (!board) return;
  const done = isDone(board);
  for (let across = 1; across <= SIZE; across++) {
    for (let up = 1; up <= SIZE; up++) {
      const odd = (across + up) % 2 === 1;
      paint(b, board, [across, up], done ? (odd ? RIGHT : YELLOW) : odd ? LIGHT : DARK);
    }
  }
  for (const cell of PROBLEMS[board.at]?.yellow ?? []) paint(b, board, cell, YELLOW);
  own(b, i, ROBOT)[0]?.teleport(center(b, board, home(board)), { rotation: { x: 0, y: yawOf(-b.fx, -b.fz) } });
}

const home = (board: Board): Cell => PROBLEMS[board.at]?.start ?? [3, 3];

function own(b: Boards, i: number, type: string): Entity[] {
  return world.getDimension(b.dim).getEntities({ type, tags: [`board${i}`] });
}

function add(b: Boards, i: number, type: string): void {
  const board = b.list[i];
  if (!board) return;
  const entity = world.getDimension(b.dim).spawnEntity(type, type === RIM ? spotAt(b, board, WIDE / 2, 0.5) : center(b, board, home(board)));
  entity.addTag(`board${i}`);
  entity.setRotation({ x: 0, y: yawOf(-b.fx, -b.fz) });
}

// ---- 만들고 치우기

const structure = (i: number): string => `mystructure:${NS}_board${i}`;

// 놓지 못하면 까닭을 돌려준다.
export function buildBoards(player: Player, count: number): string | undefined {
  if (current()) return "문제판이 이미 있다";
  const dimension = player.dimension;
  const list = lineUp(player, count, WIDE).map(freshBoard);
  const b: Boards = { dim: dimension.id, y: Math.floor(player.location.y) - 1, ...facing(player), list };
  if (!list.every((board) => isLoaded(dimension, board, b.y, WIDE))) return "앞쪽 땅을 아직 불러오지 않았다. 몇 걸음 나아가서 다시 한다";
  if (!isFree(b.dim, list, WIDE)) return "모둠 터나 갯벌 모형과 겹친다. 다른 곳에서 다시 한다";

  const box = (board: Spot, low: number, high: number): [Vector3, Vector3] =>
    [{ x: board.x, y: b.y + low, z: board.z }, { x: board.x + WIDE - 1, y: b.y + high, z: board.z + WIDE - 1 }];
  list.forEach((board, i) => keepLand(structure(i), dimension, ...box(board, -1, HIGH)));
  save(b); // 이다음에 멈춰도 치울 수 있게 먼저 적는다
  list.forEach((board, i) => {
    dimension.fillBlocks(new BlockVolume(...box(board, 1, HIGH)), "minecraft:air");
    dimension.fillBlocks(new BlockVolume(...box(board, -1, -1)), "minecraft:stone");
    ring(dimension, board, b.y, WIDE, EDGE);
    add(b, i, RIM);
    add(b, i, ROBOT);
    lay(b, i);
    laid.add(i);
  });
  showBar();
  return undefined;
}

// 원래 땅으로 되돌린다. 불러오지 않은 곳이 있으면 false
export function clearBoards(): boolean {
  const b = current();
  if (!b) return true;
  const dimension = world.getDimension(b.dim);
  if (!b.list.every((board) => isLoaded(dimension, board, b.y, WIDE))) return false;
  for (const type of [ROBOT, RIM, BAR]) for (const entity of dimension.getEntities({ type })) entity.remove();
  b.list.forEach((board, i) => restoreLand(structure(i), dimension, { x: board.x, y: b.y - 1, z: board.z }));
  save(null);
  laid.clear();
  return true;
}

// ---- 교사 메뉴가 쓰는 것

export function boardSummary(i: number): string {
  const board = current()?.list[i];
  if (!board) return "";
  const miss = board.miss.reduce((sum, n) => sum + n, 0);
  return `${isDone(board) ? "모두 마침" : `문제 ${board.at + 1} / ${PROBLEMS.length}`} · 틀린 횟수 ${miss}`;
}

// 문제마다 틀린 횟수. 어디에서 막혔는지 본다.
export function boardReport(i: number): string {
  const board = current()?.list[i];
  return PROBLEMS.map((p, n) => `${n + 1}. ${p.text}\n   ${n < (board?.at ?? 0) ? "마침" : n === board?.at ? "푸는 중" : "아직"} · 틀린 횟수 ${board?.miss[n] ?? 0}`).join("\n");
}

export function moveBoard(i: number, to: "next" | "start"): boolean {
  const b = current(), board = b?.list[i];
  if (!b || !board || busy.has(i)) return false;
  if (to === "start") Object.assign(board, freshBoard(board));
  else board.at = Math.min(board.at + 1, PROBLEMS.length);
  save(b);
  laid.delete(i); // 가까이에 있을 때 다시 그린다
  return true;
}

export function boardFront(i: number): Vector3 | undefined {
  const b = current(), board = b?.list[i];
  return b && board ? spotAt(b, board, WIDE / 2, -1.5) : undefined;
}

// ---- 학생에게 보이는 글

const notes = new Map<string, { text: string; until: number }>(); // 잠깐 보일 글(도움말)

function say(player: Player, text: string, seconds = 3): void {
  notes.set(player.id, { text, until: system.currentTick + seconds * 20 });
  player.onScreenDisplay.setActionBar(text);
}

// 문제판 앞에 서 있으면 지금 문제(또는 도움말)
export function boardText(player: Player): string | undefined {
  const note = notes.get(player.id);
  if (note && note.until > system.currentTick) return note.text;
  notes.delete(player.id);
  const i = boardAt(player.dimension, player.location, 3);
  const board = i === undefined ? undefined : current()?.list[i];
  const problem = board && PROBLEMS[board.at];
  if (i === undefined || !problem) return undefined;
  const team = teamOf(player);
  if (team !== undefined && team !== i && !isTeacher(player)) return undefined;
  return `§6문제 ${board.at + 1}/${PROBLEMS.length} §f${problem.text}`;
}

const waiting = (player: Player, i: number): boolean => {
  const board = current()?.list[i], team = teamOf(player);
  return board !== undefined && !isDone(board) && (team === undefined || team === i);
};

export function boardGoal(player: Player): string | undefined {
  const team = teamOf(player);
  return current()?.list.some((_, i) => waiting(player, i)) ? `§6${team === undefined ? "" : `${nameOfTeam(team)} `}문제판으로 가기` : undefined;
}

export function boardTarget(player: Player): Entity | undefined {
  if (!current()) return undefined;
  return player.dimension.getEntities({ type: ROBOT, location: player.location, maxDistance: 64, closest: 10 })
    .find((robot) => current()?.list.some((_, i) => robot.hasTag(`board${i}`) && waiting(player, i)));
}

// ---- 칸 누르기

const busy = new Set<number>(); // 로봇이 움직이는 중인 문제판

function press(player: Player, block: Vector3): void {
  const b = current(), i = boardAt(player.dimension, block);
  if (!b || i === undefined || busy.has(i)) return;
  const board = b.list[i], cell = board && cellAt(b, board, block);
  const problem = board && PROBLEMS[board.at];
  if (!cell || !problem) return;
  if (!isTeacher(player)) {
    const team = teamOf(player);
    if (team === undefined) {
      setTeam(player, i);
      player.sendMessage(`§a${nameOfTeam(i)}이 되었다.`);
    } else if (team !== i) {
      return say(player, `§c${nameOfTeam(i)} 문제판이에요. 우리는 ${nameOfTeam(team)}이에요`);
    }
  }
  if (same(cell, problem.start)) return say(player, "§e로봇이 이미 서 있는 칸이에요");
  busy.add(i);
  answer(b, i, problem, cell, player)
    .catch((e: unknown) => report("문제판", e))
    .finally(() => busy.delete(i));
}

// 먼저 가로로, 다음에 세로로 지나갈 칸
function path([fromAcross, fromUp]: Cell, [toAcross, toUp]: Cell): Cell[] {
  const cells: Cell[] = [];
  let across = fromAcross, up = fromUp;
  while (across !== toAcross) cells.push([(across += Math.sign(toAcross - across)), up]);
  while (up !== toUp) cells.push([across, (up += Math.sign(toUp - up))]);
  return cells;
}

async function answer(b: Boards, i: number, problem: Problem, cell: Cell, player: Player): Promise<void> {
  const board = b.list[i], robot = own(b, i, ROBOT)[0];
  if (!board || !robot) return;
  const way = path(problem.start, cell);
  if (!await drive(b, board, robot, [problem.start, ...way], 7, TRAIL)) return;
  const team = members(b, i, player);
  if (!problem.answers.some((right) => same(right, cell))) {
    board.miss[board.at] = (board.miss[board.at] ?? 0) + 1;
    save(b);
    paint(b, board, cell, WRONG);
    for (const p of team) {
      p.playSound("note.bass");
      say(p, `§e(${cell.join(", ")})에 왔어요. §f${problem.hint}`, 6);
    }
    await system.waitTicks(30);
    if (await drive(b, board, robot, [cell, ...path(problem.start, cell).reverse().slice(1), problem.start], 3)) lay(b, i);
    return;
  }

  paint(b, board, cell, RIGHT);
  board.at++;
  board.solved++;
  save(b);
  for (const p of team) {
    p.playSound(isDone(board) ? "random.levelup" : "random.orb");
    popup(p, isDone(board) ? "문제판 완성!" : "맞았어요!", `${nameOfTeam(i)} · 푼 문제 ${board.at} / ${PROBLEMS.length}`);
  }
  if (isDone(board)) world.sendMessage(`§a${nameOfTeam(i)}이 문제를 모두 풀었다!`);
  const reached = contribute(world, board.solved, `_board${i}`);
  showBar();
  await system.waitTicks(40);
  if (current() === b) lay(b, i);
  if (!reached) return;
  await system.waitTicks(30); // 구석 알림이 다 지나간 뒤에
  openPlots();
}

// 칸을 차례로 지나간다. 도중에 문제판을 치우거나 로봇이 사라지면 false
async function drive(b: Boards, board: Board, robot: Entity, way: Cell[], ticks: number, trail?: string): Promise<boolean> {
  let from = way[0];
  for (const to of way.slice(1)) {
    if (!from) return false;
    const a = center(b, board, from), z = center(b, board, to);
    const rotation = { x: 0, y: yawOf(z.x - a.x, z.z - a.z) };
    for (let t = 1; t <= ticks; t++) {
      await system.waitTicks(1);
      if (current() !== b || !robot.isValid) return false;
      robot.teleport({ x: a.x + ((z.x - a.x) * t) / ticks, y: a.y, z: a.z + ((z.z - a.z) * t) / ticks }, { rotation });
    }
    if (trail) paint(b, board, to, trail);
    from = to;
  }
  return true;
}

// 누른 사람과, 같은 모둠이면서 문제판 가까이에 있는 사람
function members(b: Boards, i: number, player: Player): Player[] {
  return world.getAllPlayers().filter((p) =>
    p.id === player.id || (teamOf(p) === i && p.dimension.id === b.dim && boardAt(p.dimension, p.location, 8) === i));
}

// 오른쪽 단추(터치는 톡 누르기)와 왼쪽 단추를 모두 받는다. 문제판의 블록은 누구도 바꾸지 못한다.
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  const { player, block } = ev;
  const at = { ...block.location };
  const on = boardAt(player.dimension, at) !== undefined;
  if (!on && boardAt(player.dimension, placing(block, ev.blockFace)) === undefined) return;
  ev.cancel = true;
  if (on && ev.isFirstEvent) system.run(() => tryPress(player, at));
});
world.beforeEvents.playerBreakBlock.subscribe((ev) => {
  if (boardAt(ev.player.dimension, ev.block.location) !== undefined) ev.cancel = true;
});
world.afterEvents.entityHitBlock.subscribe(({ damagingEntity, hitBlock }) => {
  const player = world.getAllPlayers().find((p) => p.id === damagingEntity.id);
  if (player) tryPress(player, hitBlock.location);
});

function tryPress(player: Player, at: Vector3): void {
  try {
    if (player.isValid && at.y === current()?.y) press(player, at);
  } catch (e) {
    report("문제판 칸", e);
  }
}

// ---- 학급 점수 막대

function showBar(): void {
  const b = current(), first = b?.list[0];
  if (!b || !first) return;
  const dimension = world.getDimension(b.dim);
  if (!isLoaded(dimension, first, b.y, WIDE)) return;
  const [bar, ...extra] = dimension.getEntities({ type: BAR });
  for (const entity of extra) entity.remove();
  const entity = bar ?? dimension.spawnEntity(BAR, { ...spotAt(b, first, WIDE / 2, WIDE / 2), y: b.y - 2 });
  // 체력이 0 이면 사라지므로 1 부터 100 까지로 나타낸다.
  entity.getComponent("minecraft:health")?.setCurrentValue(Math.max(1, Math.min(100, Math.round((score() / goal()) * 100))));
  const name = `학급 점수 ${score()} / ${goal()}`;
  if (entity.nameTag !== name) entity.nameTag = name;
}

// ---- 스스로 고치기: 2초마다 기록과 실제 모습을 맞춘다. 로봇이 사라졌으면 다시 세우고, 여럿이면 하나만 남긴다.

const laid = new Set<number>();              // 이번에 월드를 연 뒤로 한 번이라도 그린 문제판
const missing = new Map<string, number>();   // 안 보인 횟수. 지형보다 엔티티가 늦게 불러와질 수 있어 바로 세우지 않는다

function repair(b: Boards, i: number): void {
  const board = b.list[i];
  if (!board || busy.has(i) || !isLoaded(world.getDimension(b.dim), board, b.y, WIDE)) return;
  for (const type of [ROBOT, RIM]) {
    const key = type + i;
    const [first, ...extra] = own(b, i, type);
    for (const entity of extra) entity.remove();
    if (first) {
      missing.delete(key);
      continue;
    }
    const times = (missing.get(key) ?? 0) + 1;
    missing.set(key, times);
    if (times < 3) return;
    missing.delete(key);
    add(b, i, type);
  }
  if (laid.has(i)) return;
  lay(b, i);
  laid.add(i);
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    try {
      const b = current();
      if (!b) return;
      b.list.forEach((_, i) => repair(b, i));
      showBar();
    } catch (e) {
      report("문제판 살피기", e);
    }
  }, 40);
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => { notes.delete(playerId); });
