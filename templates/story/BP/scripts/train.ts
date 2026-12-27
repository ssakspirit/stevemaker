// 로봇 가르치기: 모둠마다 작업장 하나. 로봇이 처음 보는 물건을 생물과 쓰레기로 나눈다.
// 로봇은 정해진 대로 움직이지 않는다. 학생이 가르친 예시와 견주어 그때그때 정한다(things.ts 의 judge).
// 차례는 시켜 보기 → 틀리는 것 보기 → 예시 가르치기 → 다시 시키기. 한 번 시킬 때마다 예시를 두 개씩 더 기억한다.
import {
  BlockVolume, system, world,
  type Dimension, type Entity, type Player, type Vector3,
} from "@minecraft/server";
import { ROBOT } from "./boards.js";
import { NS, report } from "./core.js";
import { borrows, facing, isFree, isLoaded, keepLand, lineUp, placing, restoreLand, ring, spotIn, type Frame, type Spot } from "./land.js";
import { isTeacher, refuse } from "./plots.js";
import { popup } from "./popup.js";
import { howToPress } from "./press.js";
import { countTeams, nameOfTeam, teamOf } from "./teams.js";
import {
  SIDES, SIDE_NAMES, TEACH, TEST, judge, reason, traitsOf, withJosa,
  type Lessons, type Side, type Verdict,
} from "./things.js";

const CARD = `${NS}:card`;
const LABEL = `${NS}:label`;
const KEY = `${NS}:train`;

interface Run { taught: number; right: number }  // 예시 몇 개로 몇 개를 맞혔는가
interface Shop extends Spot {
  lessons: Lessons;
  runs: Run[];
  last?: { verdicts: Verdict[]; lessons: Lessons };  // 마지막으로 시킨 결과와 그때 배운 것
  done: boolean;
}
interface Shops extends Frame {
  dim: string;
  list: Shop[];
}

const WIDE = 15;       // 테두리를 포함한 한 변
const HIGH = 5;
const PER_RUN = 2;     // 한 번 시킬 때마다 더 기억하는 예시 수
const FLOOR = "minecraft:smooth_stone", EDGE = "minecraft:gray_concrete", BLANK = "minecraft:white_concrete";
const COLOR: Record<Side, string> = { life: "minecraft:light_blue_concrete", waste: "minecraft:orange_concrete" };
const TEXT: Record<Side, string> = { life: "§b", waste: "§6" };
const RIGHT = "minecraft:lime_concrete", WRONG = "minecraft:red_concrete", UNSURE = "minecraft:yellow_concrete";

// ---- 자리. 앞 왼쪽 모서리에서 오른쪽으로 u, 앞으로 v 번째 블록

type Tile = readonly [u: number, v: number];
const TEACH_AT: Tile[] = [[2, 2], [5, 2], [8, 2], [11, 2], [3, 4], [6, 4], [9, 4], [12, 4]];
const TEACH_ORDER = [0, 4, 2, 6, 5, 1, 7, 3];  // 생물끼리 모여 있지 않게 섞는다
const TEST_AT: Tile[] = [2, 4, 6, 8, 10, 12].map((u) => [u, 12]);
const HOME: Tile = [7, 6];
const BIN: Record<Side, number> = { life: 1, waste: 9 };  // 나누어 담는 곳(가로 5칸, 세로 4칸)이 시작되는 곳
const slot = (side: Side, n: number): Tile => [BIN[side] + (n % 3) * 2, n < 3 ? 10 : 8];

let loaded: Shops | null | undefined;

function current(): Shops | null {
  if (loaded === undefined) {
    const saved = world.getDynamicProperty(KEY);
    loaded = typeof saved === "string" ? (JSON.parse(saved) as Shops) : null;
  }
  return loaded;
}

function save(next: Shops | null): void {
  loaded = next;
  world.setDynamicProperty(KEY, next ? JSON.stringify(next) : undefined);
}

export const shopCount = (): number => current()?.list.length ?? 0;
countTeams(shopCount);
borrows(() => { const s = current(); return s ? s.list.map(({ x, z }) => ({ x, z, dim: s.dim, size: WIDE })) : []; });

const freshShop = ({ x, z }: Spot): Shop => ({ x, z, lessons: TEACH.map(() => null), runs: [], done: false });
const taught = (shop: Shop): number => shop.lessons.filter((lesson) => lesson).length;
const room = (shop: Shop): number => Math.min(TEACH.length, shop.runs.length * PER_RUN);
const ground = (s: Shops): Dimension => world.getDimension(s.dim);
const isHere = (s: Shops, shop: Spot): boolean => isLoaded(ground(s), shop, s.y, WIDE);
const mid = (s: Shops, shop: Spot, [u, v]: Tile, high = 0): Vector3 => {
  const at = spotIn(s, shop, WIDE, u + 0.5, v + 0.5);
  return { ...at, y: at.y + high };
};

function paint(s: Shops, shop: Spot, [u, v]: Tile, block: string, wide = 1, deep = 1): void {
  const a = mid(s, shop, [u, v]), b = mid(s, shop, [u + wide - 1, v + deep - 1]);
  ground(s).fillBlocks(new BlockVolume(
    { x: Math.floor(Math.min(a.x, b.x)), y: s.y, z: Math.floor(Math.min(a.z, b.z)) },
    { x: Math.floor(Math.max(a.x, b.x)), y: s.y, z: Math.floor(Math.max(a.z, b.z)) },
  ), block);
}

function shopAt(dimension: Dimension, at: Vector3, margin = 0): number | undefined {
  const s = current();
  if (!s || dimension.id !== s.dim || at.y < s.y - 1 - margin || at.y >= s.y + 1 + HIGH + margin) return undefined;
  const i = s.list.findIndex((o) =>
    at.x >= o.x - margin && at.x < o.x + WIDE + margin && at.z >= o.z - margin && at.z < o.z + WIDE + margin);
  return i < 0 ? undefined : i;
}

// ---- 작업장에 있어야 하는 것들. 이름은 엔티티에 붙이는 태그이기도 하다.

interface Piece { tag: string; type: string; tile: Tile; high: number; name: string; thing?: number }

const TALK_HIGH = 1.5, CARRY_HIGH = 1.2, TALK_CARRY = 3.4; // 들고 갈 때는 그림의 이름 위로 말풍선을 올린다
const teachName = (shop: Shop, i: number): string => {
  const side = shop.lessons[i];
  return `§f${TEACH[i]?.name}` + (side ? `\n${TEXT[side]}${SIDE_NAMES[side]}` : "");
};
const scoreLine = (shop: Shop): string =>
  shop.runs.length ? `맞힌 수 ${shop.runs.slice(-6).map((r) => r.right).join(" → ")}` : "아직 배운 것이 없어요";

function pieces(shop: Shop, i: number): Piece[] {
  const used: Record<Side, number> = { life: 0, waste: 0 };
  return [
    { tag: "robot", type: ROBOT, tile: HOME, high: 0, name: "" },
    { tag: "talk", type: LABEL, tile: HOME, high: TALK_HIGH, name: "" },
    { tag: "head", type: LABEL, tile: [7, 14], high: 4.2, name: `§l§6${nameOfTeam(i)} 로봇§r\n§f${scoreLine(shop)}` },
    ...SIDES.map((side): Piece => ({ tag: side, type: LABEL, tile: [BIN[side] + 2, 9], high: 2.6, name: `§l${TEXT[side]}${SIDE_NAMES[side]}` })),
    ...TEACH.map((_, n): Piece => ({ tag: `teach${n}`, type: CARD, tile: teachTile(n), high: 0, name: teachName(shop, n), thing: n })),
    ...TEST.map((thing, n): Piece => {
      const side = shop.last?.verdicts[n]?.side;
      return {
        tag: `test${n}`, type: CARD, tile: side ? slot(side, used[side]++) : TEST_AT[n] ?? HOME, high: 0,
        name: `§f${thing.name}`, thing: TEACH.length + n,
      };
    }),
  ];
}
const teachTile = (n: number): Tile => TEACH_AT[TEACH_ORDER.indexOf(n)] ?? HOME;

const own = (s: Shops, i: number): Entity[] => [ROBOT, LABEL, CARD].flatMap((type) => ground(s).getEntities({ type, tags: [`train${i}`] }));
const find = (s: Shops, i: number, tag: string): Entity | undefined => own(s, i).find((entity) => entity.hasTag(tag));

// 앞에 선 사람을 보게 한다.
const front = (s: Shops): { x: number; y: number } => ({ x: 0, y: (Math.atan2(s.fx, -s.fz) * 180) / Math.PI });

function put(s: Shops, shop: Shop, i: number, piece: Piece): void {
  const entity = ground(s).spawnEntity(piece.type, mid(s, shop, piece.tile, piece.high));
  entity.addTag(`train${i}`);
  entity.addTag(piece.tag);
  if (piece.thing !== undefined) entity.setProperty(`${NS}:thing`, piece.thing);
  entity.nameTag = piece.name;
  entity.setRotation(front(s));
}

// 기록대로 바닥을 칠하고 모든 것을 제자리에 놓는다.
function lay(s: Shops, i: number): void {
  const shop = s.list[i];
  if (!shop) return;
  const all = pieces(shop, i), entities = own(s, i);
  paint(s, shop, [1, 1], FLOOR, WIDE - 2, WIDE - 2);
  for (const side of SIDES) paint(s, shop, [BIN[side], 7], COLOR[side], 5, 4);
  TEST.forEach((thing, n) => {
    const verdict = shop.last?.verdicts[n], tile = all.find((p) => p.tag === `test${n}`)?.tile ?? HOME;
    paint(s, shop, tile, !verdict ? BLANK : !verdict.side ? UNSURE : verdict.side === thing.side ? RIGHT : WRONG);
  });
  TEACH.forEach((_, n) => { const side = shop.lessons[n]; paint(s, shop, teachTile(n), side ? COLOR[side] : BLANK); });
  for (const piece of all) {
    const entity = entities.find((e) => e.hasTag(piece.tag));
    entity?.teleport(mid(s, shop, piece.tile, piece.high), { rotation: front(s) });
    if (entity) entity.nameTag = piece.name;
  }
}

// ---- 만들고 치우기

const structure = (i: number): string => `mystructure:${NS}_train${i}`;

// 놓지 못하면 까닭을 돌려준다.
export function buildShops(player: Player, count: number): string | undefined {
  if (current()) return "작업장이 이미 있다";
  const dimension = player.dimension;
  const list = lineUp(player, count, WIDE).map(freshShop);
  const s: Shops = { ...facing(player), dim: dimension.id, y: Math.floor(player.location.y) - 1, list };
  if (!list.every((shop) => isHere(s, shop))) return "앞쪽 땅을 아직 불러오지 않았다. 몇 걸음 나아가서 다시 한다";
  if (!isFree(s.dim, list, WIDE)) return "이미 만들어 둔 다른 자리와 겹친다. 다른 곳에서 다시 한다";
  const box = (shop: Spot, low: number, high: number): [Vector3, Vector3] =>
    [{ x: shop.x, y: s.y + low, z: shop.z }, { x: shop.x + WIDE - 1, y: s.y + high, z: shop.z + WIDE - 1 }];
  list.forEach((shop, i) => keepLand(structure(i), dimension, ...box(shop, -1, HIGH)));
  save(s); // 이다음에 멈춰도 치울 수 있게 먼저 적는다
  list.forEach((shop, i) => {
    dimension.fillBlocks(new BlockVolume(...box(shop, 1, HIGH)), "minecraft:air");
    dimension.fillBlocks(new BlockVolume(...box(shop, -1, -1)), "minecraft:stone");
    ring(dimension, shop, s.y, WIDE, EDGE);
    for (const piece of pieces(shop, i)) put(s, shop, i, piece);
    lay(s, i);
    laid.add(i);
  });
  return undefined;
}

// 원래 땅으로 되돌린다. 불러오지 않은 곳이 있으면 false
export function clearShops(): boolean {
  const s = current();
  if (!s) return true;
  if (!s.list.every((shop) => isHere(s, shop))) return false;
  s.list.forEach((shop, i) => {
    for (const entity of own(s, i)) entity.remove();
    restoreLand(structure(i), ground(s), { x: shop.x, y: s.y - 1, z: shop.z });
  });
  save(null);
  laid.clear();
  return true;
}

// ---- 교사 메뉴가 쓰는 것

export function shopSummary(i: number): string {
  const shop = current()?.list[i];
  if (!shop) return "";
  return `${shop.done ? "모두 맞힘" : `${shop.runs.length}번 시킴`} · ${scoreLine(shop)}`;
}

// 시킬 때마다 몇 개를 가르쳐 몇 개를 맞혔는지, 지금 무엇을 어떻게 가르쳤는지
export function shopReport(i: number): string {
  const shop = current()?.list[i];
  if (!shop) return "";
  const runs = shop.runs.map((r, n) => `${n + 1}번째: 예시 ${r.taught}개 → ${r.right} / ${TEST.length}`);
  const lessons = TEACH.flatMap((thing, n) => {
    const side = shop.lessons[n];
    return side ? [`${thing.name} = ${SIDE_NAMES[side]}${side === thing.side ? "" : " (잘못 가르침)"}`] : [];
  });
  return [...(runs.length ? runs : ["아직 시켜 보지 않음"]), "", "지금 가르친 예시", ...(lessons.length ? lessons : ["없음"])].join("\n");
}

export function restartShop(i: number): boolean {
  const s = current(), shop = s?.list[i];
  if (!s || !shop || busy.has(i)) return false;
  s.list[i] = freshShop(shop);
  save(s);
  laid.delete(i); // 가까이에 있을 때 다시 그린다
  return true;
}

export function shopFront(i: number): Vector3 | undefined {
  const s = current(), shop = s?.list[i];
  return s && shop ? spotIn(s, shop, WIDE, WIDE / 2, -1.5) : undefined;
}

// ---- 학생에게 보이는 글

const notes = new Map<string, { text: string; until: number }>(); // 잠깐 보일 글

function say(player: Player, text: string, seconds = 5): void {
  notes.set(player.id, { text, until: system.currentTick + seconds * 20 });
  player.onScreenDisplay.setActionBar(text);
}

// 작업장 앞에 서 있으면 지금 할 일(또는 누른 것의 설명)
export function shopText(player: Player): string | undefined {
  const note = notes.get(player.id);
  if (note && note.until > system.currentTick) return note.text;
  notes.delete(player.id);
  const i = shopAt(player.dimension, player.location, 3), team = teamOf(player);
  const shop = i === undefined ? undefined : current()?.list[i];
  if (i === undefined || !shop || (team !== undefined && team !== i && !isTeacher(player))) return undefined;
  if (busy.has(i)) return "§e로봇이 어떻게 나누는지 지켜봐요";
  const how = howToPress(player);
  if (shop.runs.length === 0) return `§6로봇에게 일 시키기 §f로봇을 ${how}`;
  if (shop.done) return `§a모두 맞혔어요! §f예시를 바꾸면 어떻게 될까요?`;
  return taught(shop) < room(shop)
    ? `§6예시 가르치기 ${taught(shop)}/${room(shop)} §f앞쪽 그림을 ${how}`
    : `§6다시 시켜 보기 §f로봇을 ${how}`;
}

const waiting = (player: Player, i: number): boolean => {
  const shop = current()?.list[i], team = teamOf(player);
  return shop !== undefined && !shop.done && (team === undefined || team === i);
};

export function shopGoal(player: Player): string | undefined {
  const team = teamOf(player);
  return current()?.list.some((_, i) => waiting(player, i)) ? `§6${team === undefined ? "" : `${nameOfTeam(team)} `}로봇 가르치러 가기` : undefined;
}

export function shopTarget(player: Player): Entity | undefined {
  if (!current()) return undefined;
  return player.dimension.getEntities({ type: ROBOT, location: player.location, maxDistance: 64, closest: 16 })
    .find((robot) => current()?.list.some((_, i) => robot.hasTag(`train${i}`) && waiting(player, i)));
}

// ---- 누르기

const busy = new Set<number>(); // 로봇이 일하는 중인 작업장

function press(player: Player, i: number, target: Entity): void {
  const s = current(), shop = s?.list[i];
  if (!s || !shop) return;
  const no = refuse(player, i, "로봇");
  if (no) return say(player, no, 3);
  if (busy.has(i)) return say(player, "§e로봇이 일하는 중이에요. 끝나면 눌러요", 2);
  if (target.hasTag("robot")) return start(s, shop, i, player);
  const teach = TEACH.findIndex((_, n) => target.hasTag(`teach${n}`));
  if (teach >= 0) return teachCard(s, shop, i, teach, player);
  const test = TEST.findIndex((_, n) => target.hasTag(`test${n}`));
  if (test >= 0) explain(shop, test, player);
}

// 누를 때마다 안 가르침 → 생물 → 쓰레기 → 안 가르침
function teachCard(s: Shops, shop: Shop, i: number, n: number, player: Player): void {
  const thing = TEACH[n];
  if (!thing) return;
  if (shop.runs.length === 0) return say(player, `§e먼저 로봇에게 일을 시켜 봐요 §f로봇을 ${howToPress(player)}`);
  const before = shop.lessons[n];
  if (!before && taught(shop) >= room(shop)) {
    return say(player, `§e지금은 예시를 ${room(shop)}개까지 기억해요. §f로봇에게 일을 시키면 늘어나요`);
  }
  const side = !before ? "life" : before === "life" ? "waste" : null;
  shop.lessons[n] = side;
  save(s);
  paint(s, shop, teachTile(n), side ? COLOR[side] : BLANK);
  const card = find(s, i, `teach${n}`);
  if (card) card.nameTag = teachName(shop, n);
  player.playSound(side ? "random.orb" : "random.pop");
  say(player, `§f${thing.name} → ${side ? TEXT[side] + SIDE_NAMES[side] : "§7안 가르침"} §7(${traitsOf(thing)})`);
}

// 나눈 물건을 누르면 로봇이 왜 그랬는지 알려 준다.
function explain(shop: Shop, n: number, player: Player): void {
  const thing = TEST[n], verdict = shop.last?.verdicts[n];
  if (!thing) return;
  say(player, verdict && shop.last
    ? `§f${thing.name} → ${verdict.side ? TEXT[verdict.side] + SIDE_NAMES[verdict.side] : "§e?"} §f${reason(thing, verdict, shop.last.lessons)}`
    : `§f${thing.name} §7(${traitsOf(thing)})`, 8);
}

function start(s: Shops, shop: Shop, i: number, player: Player): void {
  if (shop.last && shop.last.lessons.every((lesson, n) => lesson === shop.lessons[n])) {
    return say(player, "§e가르친 것이 아까와 똑같아요. §f예시를 더하거나 바꿔 봐요");
  }
  busy.add(i);
  work(s, shop, i, player)
    .catch((e: unknown) => report("로봇 작업장", e))
    .finally(() => {
      busy.delete(i);
      laid.delete(i); // 도중에 멈추었더라도 기록대로 다시 그린다
    });
}

async function work(s: Shops, shop: Shop, i: number, player: Player): Promise<void> {
  const { last, ...rest } = shop;
  // 물건을 제자리로 돌려놓는다. 기록은 끝까지 마친 뒤에 바꾼다.
  s.list[i] = rest;
  lay(s, i);
  s.list[i] = shop;
  const robot = find(s, i, "robot"), talk = find(s, i, "talk");
  if (!robot || !talk) return;
  const lessons = [...shop.lessons], verdicts: Verdict[] = [], used: Record<Side, number> = { life: 0, waste: 0 };
  let at = HOME, right = 0;

  // 로봇과 말풍선, 들고 있는 그림을 함께 옮긴다. 도중에 작업장을 치우거나 무엇이 사라지면 false
  const go = async (to: Tile, ticks: number, card?: Entity): Promise<boolean> => {
    const a = mid(s, shop, at), z = mid(s, shop, to);
    const rotation = { x: 0, y: (Math.atan2(a.x - z.x, z.z - a.z) * 180) / Math.PI };
    for (let t = 1; t <= ticks; t++) {
      await system.waitTicks(1);
      if (current() !== s || ![robot, talk, ...(card ? [card] : [])].every((e) => e.isValid)) return false;
      const here = { x: a.x + ((z.x - a.x) * t) / ticks, y: a.y, z: a.z + ((z.z - a.z) * t) / ticks };
      robot.teleport(here, { rotation });
      talk.teleport({ ...here, y: here.y + (card ? TALK_CARRY : TALK_HIGH) });
      card?.teleport({ ...here, y: here.y + CARRY_HIGH }, { rotation: front(s) });
    }
    at = to;
    return true;
  };
  const near = (): Player[] => members(s, i, player);

  for (const [n, thing] of TEST.entries()) {
    const card = find(s, i, `test${n}`), [u, v] = TEST_AT[n] ?? HOME;
    if (!card || !await go([u, v - 1], 14)) return;
    const verdict = judge(thing, lessons), { side } = verdict;
    verdicts.push(verdict);
    talk.nameTag = `§f${withJosa(thing.name, "은", "는")}…`;
    await system.waitTicks(14);
    if (!talk.isValid) return;
    talk.nameTag = `§f${reason(thing, verdict, lessons)}\n${side ? `§l${TEXT[side]}${SIDE_NAMES[side]}!` : "§l§e모르겠어요"}`;
    await system.waitTicks(26);
    const good = side === thing.side;
    if (side) {
      const place = slot(side, used[side]++);
      if (!await go(place, 16, card)) return;
      card.teleport(mid(s, shop, place), { rotation: front(s) });
      paint(s, shop, place, good ? RIGHT : WRONG);
    } else {
      if (current() !== s) return;
      paint(s, shop, [u, v], UNSURE);
    }
    if (good) right++;
    for (const p of near()) p.playSound(good ? "random.orb" : "note.bass");
  }
  talk.nameTag = "";
  if (!await go(HOME, 16)) return;

  const examples = lessons.filter((lesson) => lesson).length, first = !shop.done;
  shop.runs = [...shop.runs, { taught: examples, right }].slice(-20);
  shop.last = { verdicts, lessons };
  // 배운 것 없이 찍어서 다 맞힌 것은 마친 것으로 치지 않는다.
  const perfect = right === TEST.length && examples > 0;
  if (perfect) shop.done = true;
  save(s);
  lay(s, i);
  for (const p of near()) {
    popup(p, perfect ? "다 배웠어요!" : `${TEST.length}개 중 ${right}개`, perfect ? `예시 ${examples}개로 모두 맞혔어요` : examples ? "틀린 물건을 눌러 까닭을 알아봐요" : "아직 배운 것이 없어요");
    p.playSound(perfect ? "random.levelup" : "random.pop");
    if (perfect && first) p.sendMessage(`§a${nameOfTeam(i)} 로봇이 ${shop.runs.length}번 만에 모두 맞혔어요!\n§f로봇은 가르쳐 준 것만큼만 알아요. 예시가 모자라거나 틀리면 로봇도 틀려요.`);
  }
}

// 누른 사람과, 같은 모둠이면서 작업장 가까이에 있는 사람
function members(s: Shops, i: number, player: Player): Player[] {
  return world.getAllPlayers().filter((p) =>
    p.id === player.id || (teamOf(p) === i && p.dimension.id === s.dim && shopAt(p.dimension, p.location, 8) === i));
}

// 그림이나 로봇을 눌러도, 그 아래 바닥을 눌러도 된다. 오른쪽 단추와 왼쪽 단추(터치는 톡 누르기)를 모두 받는다.
const pressed = new Map<string, number>(); // 한 번 누른 것이 두 번으로 세이지 않게

function tryPress(player: Player, pick: (s: Shops) => Entity | undefined): void {
  try {
    const s = current(), target = s && player.isValid ? pick(s) : undefined;
    const i = target ? s?.list.findIndex((_, n) => target.hasTag(`train${n}`)) ?? -1 : -1;
    if (!target || i < 0 || system.currentTick - (pressed.get(player.id) ?? -99) < 8) return;
    pressed.set(player.id, system.currentTick);
    press(player, i, target);
  } catch (e) {
    report("로봇 작업장 누르기", e);
  }
}

const standingOn = (dimension: Dimension, block: Vector3) => (s: Shops): Entity | undefined => {
  const i = block.y === s.y ? shopAt(dimension, block) : undefined;
  return i === undefined ? undefined : own(s, i).find((e) =>
    e.typeId !== LABEL && Math.floor(e.location.x) === block.x && Math.floor(e.location.z) === block.z);
};
const isOurs = (entity: Entity): boolean => entity.typeId === CARD || (entity.typeId === ROBOT && shopAt(entity.dimension, entity.location) !== undefined);

world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  const { player, target } = ev;
  if (!isOurs(target)) return;
  ev.cancel = true;
  system.run(() => tryPress(player, () => (target.isValid ? target : undefined)));
});
world.afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
  const player = world.getAllPlayers().find((p) => p.id === damagingEntity.id);
  if (player && hitEntity.isValid && isOurs(hitEntity)) tryPress(player, () => hitEntity);
});
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  const { player, block } = ev, at = { ...block.location };
  const on = shopAt(player.dimension, at) !== undefined;
  if (!on && shopAt(player.dimension, placing(block, ev.blockFace)) === undefined) return;
  ev.cancel = true;
  if (on && ev.isFirstEvent) system.run(() => tryPress(player, standingOn(player.dimension, at)));
});
world.beforeEvents.playerBreakBlock.subscribe((ev) => {
  if (shopAt(ev.player.dimension, ev.block.location) !== undefined) ev.cancel = true;
});
world.afterEvents.entityHitBlock.subscribe(({ damagingEntity, hitBlock }) => {
  const player = world.getAllPlayers().find((p) => p.id === damagingEntity.id);
  if (player) tryPress(player, standingOn(player.dimension, hitBlock.location));
});

// ---- 스스로 고치기: 2초마다 기록과 실제 모습을 맞춘다. 사라진 것은 다시 세우고, 여럿이면 하나만 남긴다.

const laid = new Set<number>();              // 이번에 월드를 연 뒤로 한 번이라도 그린 작업장
const missing = new Map<string, number>();   // 안 보인 횟수. 지형보다 엔티티가 늦게 불러와질 수 있어 바로 세우지 않는다

function repair(s: Shops, i: number): void {
  const shop = s.list[i];
  if (!shop || busy.has(i) || !isHere(s, shop)) return;
  const entities = own(s, i);
  for (const piece of pieces(shop, i)) {
    const key = `${i}:${piece.tag}`;
    const [found, ...extra] = entities.filter((entity) => entity.hasTag(piece.tag));
    for (const entity of extra) entity.remove();
    const times = found ? 0 : (missing.get(key) ?? 0) + 1;
    missing.set(key, times);
    if (times < 3) continue;
    missing.delete(key);
    put(s, shop, i, piece);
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
      report("로봇 작업장 살피기", e);
    }
  }, 40);
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  notes.delete(playerId);
  pressed.delete(playerId);
});
