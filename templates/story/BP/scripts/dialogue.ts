// 대화 엔진: NPC 대화창 하나를 띄워 두고 장면만 바꾼다.
// 대사·버튼·다음 장면은 dialogue/<이름>.dialogue.json 에 있다. 여기서는 시작 장면을 고르고,
// 버튼이 보낸 /scriptevent 를 받아 다음 장면을 같은 창에 연다.
import { system, world, type Entity, type Player } from "@minecraft/server";
import { isPlaying, release, shoot, type Shot } from "./camera.js";
import { NS, asPlayer, command, report } from "./core.js";
import { hideHud, showHud } from "./hud.js";

type Act = (player: Player) => void;

export interface Dialogue<Id extends string> {
  name: string;                      // 장면 이름(scene_tag)은 "<name>.<장면>" 이다
  npc: string;                       // 말하는 엔티티. minecraft:npc 컴포넌트가 있어야 한다
  start: (player: Player, npc: Entity) => Id; // 사람마다 다른 장면에서 시작할 수 있다
  enter: Partial<Record<Id, Act>>;   // 장면이 열릴 때 할 일
  links?: Record<string, (player: Player) => Id | void>; // 버튼이 장면 대신 부를 이름. 장면을 돌려주면 열고, 아니면 대화를 마친다
  shot?: (player: Player, npc: Entity, id: Id) => Shot | undefined; // 장면마다 카메라. 없으면 화면을 그대로 둔다
}

interface Running {
  scene: string;
  npc: Entity;
}

const begin = new Map<string, (player: Player, npc: Entity) => void>();    // NPC 종류 → 대화 시작
const go = new Map<string, (player: Player, id: string) => void>();        // 대화 이름 → 장면 열기
const running = new Map<string, Running>();                                // 사람 → 지금 보는 장면

export function dialogue<Id extends string>(d: Dialogue<Id>): void {
  const open = (player: Player, npc: Entity, id: Id): void => {
    const scene = `${d.name}.${id}`;
    running.set(player.id, { scene, npc });
    player.runCommand(`dialogue open @e[type=${d.npc},c=1] @s ${scene}`);
    d.enter[id]?.(player);
    const shot = npc.isValid ? d.shot?.(player, npc, id) : undefined;
    if (shot) shoot(player, shot);
  };
  begin.set(d.npc, (player, npc) => {
    hideHud(player);
    open(player, npc, d.start(player, npc));
  });
  go.set(d.name, (player, id) => {
    const at = running.get(player.id);
    if (!at) return; // 이미 끝난 대화의 버튼
    const link = d.links?.[id];
    if (!link) return open(player, at.npc, id as Id); // 없는 장면이면 /dialogue 가 오류를 낸다
    const next = link(player);
    if (next === undefined) finish(player);
    else open(player, at.npc, next);
  });
}

// 누군가 대화를 시작할 때마다 부른다.
const listeners: ((player: Player) => void)[] = [];
export function onTalk(fn: (player: Player) => void): void {
  listeners.push(fn);
}

export function isTalking(player: Player): boolean {
  return running.has(player.id);
}

// 대화나 컷신 중이라 다른 것을 띄우면 안 되는가
export function isBusy(player: Player): boolean {
  return isTalking(player) || isPlaying(player);
}

// 누르지 않아도 대화를 연다(가까이 갔을 때 등).
export function startDialogue(player: Player, npc: Entity): void {
  if (isPlaying(player)) return;
  attempt(player, "시작", () => {
    for (const fn of listeners) fn(player);
    begin.get(npc.typeId)?.(player, npc);
  });
}

// 말하는 이의 얼굴을 비추는 자리. 플레이어 몸에 가리지 않게 옆으로 비켜서고, 얼굴이 대화창에 가리지 않게 조금 낮은 곳을 본다.
// 벽에 막히면 undefined(화면을 그대로 둔다)
export function closeUp(player: Player, npc: Entity): Shot | undefined {
  const n = npc.location;
  const toward = Math.atan2(player.location.z - n.z, player.location.x - n.x);
  for (const side of [0.6, -0.6]) {
    const from = { x: n.x + Math.cos(toward + side) * 2.4, y: n.y + 1.7, z: n.z + Math.sin(toward + side) * 2.4 };
    if (npc.dimension.getBlock(from)?.isAir) return { from, look: { x: n.x, y: n.y + 1.2, z: n.z }, ease: 0.6 };
  }
  return undefined;
}

world.afterEvents.playerLeave.subscribe(({ playerId }) => { running.delete(playerId); });

function finish(player: Player): void {
  running.delete(player.id);
  if (!player.isValid || isPlaying(player)) return; // 컷신으로 이어졌으면 컷신이 되돌린다
  release(player);
  showHud(player);
}

function attempt(player: Player, what: string, run: () => void): void {
  try {
    run();
  } catch (e) {
    report(`대화(${what})`, e);
    finish(player);
  }
}

// NPC 를 누르면 게임이 여는 창(크리에이티브에서는 편집 창)을 막고 우리 장면을 연다.
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  if (!begin.has(ev.target.typeId)) return;
  ev.cancel = true;
  const { player, target } = ev;
  system.run(() => { if (target.isValid) startDialogue(player, target); });
});

// 버튼: /scriptevent __NS__:talk <대화 이름>.<장면이나 link>   대화를 마치는 버튼은 end
command("talk", (src: Entity | undefined, message) => {
  const player = asPlayer(src);
  if (!player) return;
  if (message === "end") return finish(player);
  const dot = message.lastIndexOf(".");
  const open = go.get(message.slice(0, dot));
  attempt(player, message, () => {
    if (!open) throw new Error(`/scriptevent ${NS}:talk 뒤의 이름이 잘못됐다`);
    open(player, message.slice(dot + 1));
  });
});

// 창이 닫힐 때(on_close_commands) 온다. 버튼을 눌러 다음 장면으로 넘어갈 때도 올 수 있어서,
// 잠깐 기다려도 새 장면이 열리지 않았을 때만 대화를 끝낸다.
command("closed", (src, scene) => {
  const player = asPlayer(src);
  const at = player && running.get(player.id);
  if (!player || !at || at.scene !== scene) return;
  system.runTimeout(() => {
    if (running.get(player.id) === at) attempt(player, "마침", () => finish(player));
  }, 5);
});
