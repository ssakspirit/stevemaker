// 대화 엔진: NPC 대화창 하나를 띄워 두고 장면만 바꾼다.
// 대사·버튼·다음 장면은 dialogue/<이름>.dialogue.json 에 있다. 여기서는 시작 장면을 고르고,
// 버튼이 보낸 /scriptevent 를 받아 다음 장면을 같은 창에 연다.
import { system, world, type Entity, type Player } from "@minecraft/server";
import { NS, asPlayer, command, report } from "./core.js";
import { hideHud, showHud } from "./hud.js";

export interface Dialogue<Id extends string> {
  name: string;                      // 장면 이름(scene_tag)은 "<name>.<장면>" 이다
  npc: string;                       // 말하는 엔티티. minecraft:npc 컴포넌트가 있어야 한다
  start: (player: Player, npc: Entity) => Id; // 사람마다 다른 장면에서 시작할 수 있다
  enter: Partial<Record<Id, (player: Player) => void>>; // 장면이 열릴 때 할 일
}

interface Running {
  scene: string;
}

const begin = new Map<string, (player: Player, npc: Entity) => void>();    // NPC 종류 → 대화 시작
const go = new Map<string, (player: Player, scene: string) => void>();     // 대화 이름 → 장면 열기
const running = new Map<string, Running>();                                // 사람 → 지금 보는 장면

export function dialogue<Id extends string>(d: Dialogue<Id>): void {
  const actions = new Map<string, (player: Player) => void>(Object.entries<((player: Player) => void) | undefined>(d.enter)
    .flatMap(([id, run]) => (run ? [[id, run] as const] : [])));

  const open = (player: Player, id: string): void => {
    const scene = `${d.name}.${id}`;
    running.set(player.id, { scene });
    player.runCommand(`dialogue open @e[type=${d.npc},c=1] @s ${scene}`);
    actions.get(id)?.(player);
  };
  go.set(d.name, open);
  begin.set(d.npc, (player, npc) => {
    hideHud(player);
    open(player, d.start(player, npc));
  });
}

export function isTalking(player: Player): boolean {
  return running.has(player.id);
}

// 누르지 않아도 대화를 연다(가까이 갔을 때 등).
export function startDialogue(player: Player, npc: Entity): void {
  attempt(player, "시작", () => begin.get(npc.typeId)?.(player, npc));
}

world.afterEvents.playerLeave.subscribe(({ playerId }) => { running.delete(playerId); });

function finish(player: Player): void {
  running.delete(player.id);
  if (player.isValid) showHud(player);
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

// 버튼: /scriptevent __NS__:talk <대화 이름>.<장면>   대화를 마치는 버튼은 end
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
