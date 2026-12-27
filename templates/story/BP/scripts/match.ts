// 모둠 대결: 문제를 보고 답이라고 생각하는 칸으로 달려간다. 문제는 quiz.ts 의 표에 있다.
// 차례는 모둠 확인 → 설명 → 3·2·1 → 문제들 → 판정 → 시상 → 정리. 어디에서 멈춰도 정리는 반드시 거친다.
// 점수는 맞힌 사람 수가 아니라 모둠에서 맞힌 비율로 준다. 모둠마다 사람 수가 달라도 공평하고, 서로 알려 줄 까닭이 생긴다.
import {
  BlockVolume, DisplaySlotId, system, world,
  type Dimension, type Player, type Vector3,
} from "@minecraft/server";
import { play, skipPlay, type TimedShot } from "./camera.js";
import { NS, report } from "./core.js";
import { isBusy } from "./dialogue.js";
import {
  borrows, facing, isFree, isLoaded, keepLand, lineUp, offsetIn, placing, restoreLand, ring, spotIn,
  type Frame, type Spot,
} from "./land.js";
import { isTeacher } from "./plots.js";
import { popup } from "./popup.js";
import { QUIZ, type Quiz } from "./quiz.js";
import { countTeams, nameOfTeam, setTeam, teamCount, teamOf } from "./teams.js";

const LABEL = `${NS}:label`;       // 칸 위에 떠 있는 글자. 눈에 보이지 않는 엔티티의 이름이다
const MINE = "match";              // 대결장 글자에 붙이는 태그. 같은 엔티티를 로봇 작업장도 쓴다
const BOARD = `${NS}_match`;       // 화면 오른쪽 점수판
const KEY = `${NS}:field`;
const LAST = `${NS}:match_last`;   // 지난 대결 결과(교사 메뉴에서 본다)
const BACK = `${NS}:back`;         // 대결장으로 부르기 전에 있던 자리

const WIDE = 19;                   // 테두리를 포함한 한 변
const HIGH = 5;                    // 바닥 위로 비워 두는 높이
const ZONE = 5;                    // 답 칸 한 변
const ZONES = [1, 7, 13];          // 답 칸이 시작되는 곳(왼쪽부터)
const ZONE_FAR = 12;               // 답 칸까지의 거리
const FLOOR = "minecraft:smooth_stone", START = "minecraft:white_concrete", EDGE = "minecraft:gray_concrete";
const COLORS = ["minecraft:red_concrete", "minecraft:yellow_concrete", "minecraft:blue_concrete"];
const RIGHT = "minecraft:lime_concrete", WRONG = "minecraft:light_gray_concrete";

const BOT = -1; // 겨룰 모둠이 하나뿐일 때 끼는 연습 상대
const TEAM_COLORS = ["§c", "§9", "§a", "§e", "§d", "§b"];
const named = (team: number): string => (team === BOT ? "§7연습 로봇" : `${TEAM_COLORS[team % TEAM_COLORS.length]}${nameOfTeam(team)}`);
const plain = (text: string): string => text.replace(/§./g, "");

// ---- 대결장

interface Field extends Spot, Frame {
  dim: string;
  teams: number;     // 대결장만 있을 때 모둠이 몇인가
  sidebar?: string;  // 대결 전에 화면 오른쪽에 떠 있던 점수판. 끝나면 되돌린다
}

let loaded: Field | null | undefined;

function current(): Field | null {
  if (loaded === undefined) {
    const saved = world.getDynamicProperty(KEY);
    loaded = typeof saved === "string" ? (JSON.parse(saved) as Field) : null;
  }
  return loaded;
}

function save(next: Field | null): void {
  loaded = next;
  world.setDynamicProperty(KEY, next ? JSON.stringify(next) : undefined);
}

export const hasField = (): boolean => current() !== null;
countTeams(() => current()?.teams ?? 0);
borrows(() => { const f = current(); return f ? [{ x: f.x, z: f.z, dim: f.dim, size: WIDE }] : []; });

const at = (f: Field, u: number, v: number): Vector3 => spotIn(f, f, WIDE, u, v);
const ground = (f: Field): Dimension => world.getDimension(f.dim);
const isHere = (f: Field): boolean => isLoaded(ground(f), f, f.y, WIDE);

// 왼쪽 앞에서 오른쪽으로 u, 앞으로 v 번째 블록부터 wide×deep 칸의 바닥을 바꾼다.
function paint(f: Field, u: number, v: number, wide: number, deep: number, block: string): void {
  const a = at(f, u + 0.5, v + 0.5), b = at(f, u + wide - 0.5, v + deep - 0.5);
  ground(f).fillBlocks(new BlockVolume(
    { x: Math.floor(Math.min(a.x, b.x)), y: f.y, z: Math.floor(Math.min(a.z, b.z)) },
    { x: Math.floor(Math.max(a.x, b.x)), y: f.y, z: Math.floor(Math.max(a.z, b.z)) },
  ), block);
}

const paintZone = (f: Field, i: number, block: string): void => paint(f, ZONES[i] ?? 0, ZONE_FAR, ZONE, ZONE, block);

const STRUCTURE = `mystructure:${NS}_field`;

// 놓지 못하면 까닭을 돌려준다.
export function buildField(player: Player, teams: number): string | undefined {
  if (current()) return "대결장이 이미 있다";
  const [spot] = lineUp(player, 1, WIDE), dimension = player.dimension;
  if (!spot) return "놓을 자리를 찾지 못했다";
  const f: Field = { ...spot, ...facing(player), y: Math.floor(player.location.y) - 1, dim: dimension.id, teams };
  if (!isHere(f)) return "앞쪽 땅을 아직 불러오지 않았다. 몇 걸음 나아가서 다시 한다";
  if (!isFree(f.dim, [f], WIDE)) return "이미 만들어 둔 다른 자리와 겹친다. 다른 곳에서 다시 한다";
  const low = { x: f.x, y: f.y - 1, z: f.z }, high = { x: f.x + WIDE - 1, y: f.y + HIGH, z: f.z + WIDE - 1 };
  keepLand(STRUCTURE, dimension, low, high);
  save(f); // 이다음에 멈춰도 치울 수 있게 먼저 적는다
  dimension.fillBlocks(new BlockVolume({ ...low, y: f.y + 1 }, high), "minecraft:air");
  dimension.fillBlocks(new BlockVolume(low, { ...high, y: f.y - 1 }), "minecraft:stone");
  dimension.fillBlocks(new BlockVolume({ ...low, y: f.y }, { ...high, y: f.y }), FLOOR);
  ring(dimension, f, f.y, WIDE, EDGE);
  paint(f, 1, 1, WIDE - 2, 3, START);
  ZONES.forEach((_, i) => paintZone(f, i, COLORS[i] ?? FLOOR));
  return undefined;
}

// 원래 땅으로 되돌린다. 치우지 못하면 까닭을 돌려준다.
export function clearField(): string | undefined {
  const f = current();
  if (!f) return undefined;
  if (match) return "대결을 하는 중이다. 먼저 대결을 끝낸다";
  if (!isHere(f)) return "대결장에서 너무 멀다. 가까이 가서 다시 한다";
  removeLabels(f);
  restoreLand(STRUCTURE, ground(f), { x: f.x, y: f.y - 1, z: f.z });
  save(null);
  return undefined;
}

function inField(f: Field, dimension: Dimension, p: Vector3): boolean {
  return dimension.id === f.dim && p.y >= f.y - 1 && p.y < f.y + 1 + HIGH
    && p.x >= f.x && p.x < f.x + WIDE && p.z >= f.z && p.z < f.z + WIDE;
}

// 서 있는 답 칸(왼쪽부터 0, 1, 2). 칸 밖이면 undefined
function zoneOf(f: Field, player: Player): number | undefined {
  if (!inField(f, player.dimension, player.location)) return undefined;
  const { u, v } = offsetIn(f, f, WIDE, player.location);
  if (v < ZONE_FAR || v >= ZONE_FAR + ZONE) return undefined;
  const i = ZONES.findIndex((from) => u >= from && u < from + ZONE);
  return i < 0 ? undefined : i;
}

function removeLabels(f: Field): void {
  for (const label of ground(f).getEntities({ type: LABEL, tags: [MINE] })) label.remove();
}

function addLabel(f: Field, u: number, v: number, high: number, text: string): void {
  const spot = at(f, u, v);
  const label = ground(f).spawnEntity(LABEL, { ...spot, y: spot.y + high });
  label.addTag(MINE);
  label.nameTag = text;
}

// ---- 대결 한 판

export interface Options {
  count: number;     // 문제 수
  seconds: number;   // 한 문제에 생각하고 달릴 시간
  join: boolean;     // 시작한 사람도 함께 한다
}

interface Match extends Options {
  host: string;                      // 시작한 사람
  scores: Map<number, number>;       // 모둠 → 점수
  text: string;                      // 지금 화면 아래에 보일 글
  intro: boolean;                    // 설명하는 중
  stop?: "judge" | "cancel";         // 지금 점수로 끝내기 / 없던 일로 하기
  report: string[];                  // 문제마다 몇 명이 맞혔는가
}

let match: Match | undefined;

export const isMatching = (): boolean => match !== undefined;
export const isIntro = (): boolean => match?.intro === true;
export const lastResult = (): string | undefined => {
  const saved = world.getDynamicProperty(LAST);
  return typeof saved === "string" ? saved : undefined;
};

// 대결하는 동안에는 다른 할 일 대신 이 글을 보인다.
export const matchText = (): string | undefined => match?.text;

export function matchState(): string {
  if (!match) return "";
  return `${plain(match.text)}\n${ranking(match).map(([team, score]) => `${plain(named(team))} ${score}점`).join(" · ")}`;
}

export function skipIntro(): void {
  if (!match?.intro) return;
  match.intro = false;
  for (const player of world.getAllPlayers()) skipPlay(player);
}

export function stopMatch(how: "judge" | "cancel"): void {
  if (!match) return;
  match.stop = how;
  skipIntro();
}

// 겨루는 사람. 시작한 교사와 스스로 크리에이티브인 사람은 구경한다.
const plays = (m: Match, p: Player): boolean => (p.id === m.host ? m.join : !isTeacher(p));
const players = (m: Match): Player[] => world.getAllPlayers().filter((p) => plays(m, p));
const members = (m: Match, team: number): Player[] => players(m).filter((p) => teamOf(p) === team);
const ranking = (m: Match): [number, number][] => [...m.scores].sort((a, b) => b[1] - a[1]);

// 시작하지 못하면 까닭을 돌려준다.
export function startMatch(host: Player, options: Options): string | undefined {
  const f = current();
  if (!f) return "대결장이 없다";
  if (match) return "이미 대결하는 중이다";
  if (!isHere(f)) return "대결장에서 너무 멀다. 가까이 가서 다시 한다";
  const m: Match = { ...options, host: host.id, scores: new Map(), text: "§6곧 모둠 대결을 시작해요", intro: false, report: [] };
  if (players(m).length === 0) return "겨룰 사람이 없다. 혼자 해 보려면 '나도 함께 하기'를 켠다";
  match = m;
  run(f, m)
    .catch((e: unknown) => report("모둠 대결", e))
    .finally(() => {
      match = undefined;
      tidy(f);
    });
  return undefined;
}

async function run(f: Field, m: Match): Promise<void> {
  gather(f, m, true);
  if (m.scores.size < 2) m.scores.set(BOT, 0);
  removeLabels(f);
  await explain(f, m);
  if (!await countDown(m)) return;
  showScores(f, m);
  const quizzes = shuffled(QUIZ).slice(0, m.count);
  for (const [n, quiz] of quizzes.entries()) {
    if (!await ask(f, m, quiz, `문제 ${n + 1}/${quizzes.length}`)) break;
  }
  if (m.stop === "cancel") {
    for (const p of world.getAllPlayers()) p.sendMessage("§e선생님이 대결을 멈추었어요. 점수는 남지 않아요.");
    return;
  }
  await judge(m);
}

// 멈추라고 하면 false. 기다리는 동안 0.25초마다 살핀다.
async function wait(m: Match, ticks: number): Promise<boolean> {
  for (let left = ticks; left > 0 && !m.stop; left -= 5) await system.waitTicks(Math.min(5, left));
  return !m.stop;
}

// 모둠이 없는 사람은 사람이 가장 적은 모둠에 넣고, 대결장 밖에 있는 사람은 출발선으로 데려온다. 늦게 온 사람도 여기에서 들어온다.
// 시작할 때(start)는 대결장 안에 있던 사람도 출발선에 세운다.
function gather(f: Field, m: Match, start = false): void {
  const all = players(m);
  for (const player of all) {
    if (teamOf(player) === undefined) {
      const sizes = Array.from({ length: Math.max(2, teamCount()) }, (_, team) => members(m, team).length);
      setTeam(player, sizes.indexOf(Math.min(...sizes)));
    }
    const team = teamOf(player) ?? 0;
    if (!m.scores.has(team)) m.scores.set(team, 0);
    player.nameTag = `${named(team)} §f${player.name}`;
  }
  const teams = [...m.scores.keys()].filter((team) => team !== BOT).sort((a, b) => a - b);
  for (const player of all) {
    if (!start && inField(f, player.dimension, player.location)) continue;
    if (player.getDynamicProperty(BACK) === undefined) {
      const { x, y, z } = player.location;
      player.setDynamicProperty(BACK, JSON.stringify({ x, y, z, dim: player.dimension.id }));
    }
    const place = teams.indexOf(teamOf(player) ?? 0), row = members(m, teamOf(player) ?? 0).findIndex((p) => p.id === player.id);
    const u = 1 + ((place + 0.5) * (WIDE - 2)) / teams.length;
    player.teleport(at(f, u, 1.5 + (row % 3) * 0.8), { dimension: ground(f), facingLocation: at(f, u, WIDE) });
  }
}

const EXPLAIN = [
  "§f문제가 나오면 답이라고 생각하는 §e칸으로 달려가요",
  "§f모둠이 §e모두 맞히면 3점§f, 절반 이상이면 2점이에요",
  "§f시간이 있을 때 §e모둠 친구와 의논해요",
];

async function explain(f: Field, m: Match): Promise<void> {
  m.intro = true;
  m.text = "§6설명을 듣고 있어요";
  const middle = at(f, WIDE / 2, ZONE_FAR + 2);
  const above = (u: number, v: number, high: number): Vector3 => { const p = at(f, u, v); return { ...p, y: p.y + high }; };
  const shots: TimedShot[] = [
    { from: above(WIDE / 2, -4, 9), look: middle, seconds: 3.5, ...text(0) },
    { from: above(2, 3, 5), look: middle, ease: 2, seconds: 2.5, ...text(1) },
    { from: above(WIDE - 2, 3, 5), look: middle, ease: 2, seconds: 2.5, ...text(2) },
  ];
  // 대화창을 열어 둔 사람은 카메라를 옮기지 않고 기다린다.
  await Promise.all(players(m).filter((p) => !isBusy(p)).map((p) => play(p, shots)));
  m.intro = false;
}
const text = (i: number): { text: string } => ({ text: EXPLAIN[i] ?? "" });

async function countDown(m: Match): Promise<boolean> {
  m.text = "§6준비!";
  for (const [i, word] of ["§e3", "§e2", "§e1", "§a시작!"].entries()) {
    for (const p of players(m)) {
      p.onScreenDisplay.setTitle(word, { fadeInDuration: 0, stayDuration: 18, fadeOutDuration: 4 });
      p.playSound(i < 3 ? "note.harp" : "random.levelup", { pitch: 1 + i * 0.1 });
    }
    if (!await wait(m, 20)) return m.stop === "judge";
  }
  return true;
}

// 멈추라고 하면 false
async function ask(f: Field, m: Match, quiz: Quiz, head: string): Promise<boolean> {
  gather(f, m);
  const order = shuffled([0, 1, 2]); // 칸마다 몇째 것을 놓는가. 0 이 답이다
  const answer = order.indexOf(0);
  removeLabels(f);
  order.forEach((which, i) => {
    paintZone(f, i, COLORS[i] ?? FLOOR);
    addLabel(f, (ZONES[i] ?? 0) + ZONE / 2, ZONE_FAR + ZONE / 2, 2.4, `§l§f${quiz.choices[which]}`);
  });
  addLabel(f, WIDE / 2, WIDE - 0.5, 4.2, `§6${head}\n§l§f${quiz.text}`);
  for (const p of players(m)) {
    p.playSound("note.pling");
    p.sendMessage(`§6${head} §f${quiz.text}`);
  }
  for (let left = m.seconds; left > 0; left--) {
    m.text = `${left <= 3 ? "§c" : "§e"}${left}초 §f${quiz.text}`;
    showText(m);
    if (left <= 3) for (const p of players(m)) p.playSound("note.hat");
    if (!await wait(m, 20)) return false;
  }

  // 답을 보여 주고 점수를 준다.
  ZONES.forEach((_, i) => paintZone(f, i, i === answer ? RIGHT : WRONG));
  m.text = `§a답은 ${quiz.choices[0]}! §f${quiz.why}`;
  showText(m);
  let all = 0, rights = 0;
  for (const team of m.scores.keys()) {
    const group = members(m, team);
    const right = group.filter((p) => zoneOf(f, p) === answer);
    all += group.length;
    rights += right.length;
    const points = team === BOT ? (Math.random() < 0.5 ? 2 : 0) : pointsFor(right.length, group.length);
    m.scores.set(team, (m.scores.get(team) ?? 0) + points);
    for (const p of group) {
      const good = right.includes(p);
      p.playSound(good ? "random.orb" : "note.bass");
      popup(p, good ? "맞았어요!" : "아쉬워요", `${nameOfTeam(team)} ${right.length}/${group.length}명 · ${points}점`);
    }
  }
  m.report.push(`${quiz.text} ${rights}/${all}명`);
  showScores(f, m);
  return wait(m, 100);
}

function pointsFor(right: number, all: number): number {
  if (right === 0) return 0;
  if (right === all) return 3;
  return right * 2 >= all ? 2 : 1;
}

function showText(m: Match): void {
  for (const p of world.getAllPlayers()) if (!isBusy(p)) p.onScreenDisplay.setActionBar(m.text);
}

// 1등이 여럿이면 함께 이긴 것으로 한다.
async function judge(m: Match): Promise<void> {
  const order = ranking(m), best = order[0]?.[1] ?? 0;
  const winners = best > 0 ? order.filter(([, score]) => score === best).map(([team]) => team) : [];
  const names = winners.map((team) => named(team)).join("§f, ");
  const headline = winners.length === 0 ? "§f이번에는 이긴 모둠이 없어요" : `${names} §f${winners.length > 1 ? "공동 우승" : "우승"}`;
  m.text = headline;
  const lines = order.map(([team, score]) => `${1 + order.filter(([, s]) => s > score).length}등 ${named(team)} §f${score}점`);
  world.setDynamicProperty(LAST, plain([...lines, "", "문제마다 맞힌 사람", ...m.report].join("\n")).slice(0, 8000));
  for (const p of world.getAllPlayers()) {
    const team = plays(m, p) ? teamOf(p) : undefined, won = team !== undefined && winners.includes(team);
    p.onScreenDisplay.setTitle(won ? "§6우승!" : team === undefined ? "§f대결 끝" : "§f수고했어요!", {
      subtitle: headline, fadeInDuration: 5, stayDuration: 80, fadeOutDuration: 15,
    });
    p.playSound(won ? "random.levelup" : "random.orb");
    p.sendMessage(`§6모둠 대결 결과\n§f${lines.join("\n§f")}`);
    if (p.id === m.host) p.sendMessage(`§7문제마다 맞힌 사람\n${m.report.join("\n")}`);
  }
  showText(m);
  for (let burst = 0; burst < 4; burst++) {
    for (const team of winners) for (const p of members(m, team)) {
      p.dimension.spawnEntity("minecraft:fireworks_rocket", { ...p.location, y: p.location.y + 2 });
    }
    await system.waitTicks(25);
  }
}

function shuffled<T>(list: readonly T[]): T[] {
  const left = [...list], out: T[] = [];
  while (left.length) out.push(...left.splice(Math.floor(Math.random() * left.length), 1));
  return out;
}

// ---- 점수판

function showScores(f: Field, m: Match): void {
  let board = world.scoreboard.getObjective(BOARD);
  if (!board) {
    const before = world.scoreboard.getObjectiveAtDisplaySlot(DisplaySlotId.Sidebar)?.objective.id;
    save({ ...f, ...(before ? { sidebar: before } : {}) });
    board = world.scoreboard.addObjective(BOARD, "§l모둠 대결");
    world.scoreboard.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar, { objective: board });
  }
  for (const [team, score] of m.scores) board.setScore(named(team), score);
}

function hideScores(f: Field): void {
  if (!world.scoreboard.getObjective(BOARD)) return;
  world.scoreboard.removeObjective(BOARD);
  const { sidebar, ...rest } = current() ?? f;
  const before = sidebar === undefined ? undefined : world.scoreboard.getObjective(sidebar);
  if (before) world.scoreboard.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar, { objective: before });
  save(rest);
}

// ---- 정리: 대결이 어떻게 끝났든, 도중에 월드를 닫았다 열었든 여기를 거친다. 되돌릴 것이 없으면 아무 일도 하지 않는다.

function tidy(f: Field): void {
  const steps: (() => void)[] = [
    () => hideScores(f),
    () => {
      if (!isHere(f)) return;
      removeLabels(f);
      ZONES.forEach((_, i) => paintZone(f, i, COLORS[i] ?? FLOOR));
    },
    ...world.getAllPlayers().map((p) => () => sendBack(p)),
  ];
  // 하나가 잘못되어도 나머지는 되돌린다.
  for (const step of steps) {
    try {
      step();
    } catch (e) {
      report("대결 정리", e);
    }
  }
}

function sendBack(player: Player): void {
  if (player.nameTag !== player.name) player.nameTag = player.name;
  const saved = player.getDynamicProperty(BACK);
  if (typeof saved !== "string") return;
  const { dim, ...spot } = JSON.parse(saved) as Vector3 & { dim: string };
  player.teleport(spot, { dimension: world.getDimension(dim) });
  player.setDynamicProperty(BACK, undefined);
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn || match) return; // 하는 중이면 다음 문제에서 들어온다
  try {
    if (player.getDynamicProperty(BACK) !== undefined) sendBack(player);
  } catch (e) {
    report("대결 전 자리로", e);
  }
});
world.afterEvents.worldLoad.subscribe(() => {
  try {
    const f = current();
    if (f) hideScores(f);
  } catch (e) {
    report("대결 점수판", e);
  }
  // 도중에 월드를 닫아 남은 글자를 지운다. 가까이 가서 지형이 불러와져야 보인다.
  system.runInterval(() => {
    try {
      const f = current();
      if (f && !match && isHere(f)) removeLabels(f);
    } catch (e) {
      report("대결장 살피기", e);
    }
  }, 60);
});

// 대결장의 블록은 누구도 바꾸지 못한다.
world.beforeEvents.playerBreakBlock.subscribe((ev) => {
  const f = current();
  if (f && inField(f, ev.player.dimension, ev.block.location)) ev.cancel = true;
});
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  const f = current();
  if (f && inField(f, ev.player.dimension, placing(ev.block, ev.blockFace))) ev.cancel = true;
});
