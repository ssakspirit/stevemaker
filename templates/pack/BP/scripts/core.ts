// 공통 부품: 오류 보고, 명령 → 스크립트 연결. @minecraft/server __SERVER_VERSION__ (stable 전용).
// 2.x 에서는 스크립트가 월드보다 먼저 불러와진다. 파일 맨 바깥에서는 이벤트 구독과 system.run* 만 하고,
// world 를 만지는 일은 이벤트 안이나 world.afterEvents.worldLoad 뒤에서 한다.
import { world, system, type Entity, type Player } from "@minecraft/server";

export const NS = "__NS__";
export const BUILD = "__SM_BUILD__";   // sm.py build 가 '팩 버전 · 빌드 시각' 으로 바꾼다

// 오류를 게임 안에서 보이게 한다. 에듀는 콘텐츠 로그를 보기 어려워 채팅이 사실상 유일한 수단이다.
// 학생 화면을 어지럽히지 않도록 '관리자' 태그가 있는 사람에게만, 처음 3번만 보낸다. 마지막 오류는 diag 로 본다.
let shown = 0;
export let lastError = "";

export function report(where: string, e: unknown): void {
  lastError = `${where}: ${e}`;
  if (shown >= 3) return;
  shown++;
  console.warn(`[${NS}] ${lastError}`);
  try {
    for (const p of world.getAllPlayers()) {
      if (p.hasTag("관리자")) p.sendMessage(`§c[${NS}] ${lastError}`);
    }
  } catch (_) { /* 무시 */ }
}

// 명령을 친 사람에게만 답한다(명령 블록·함수에서 왔으면 모두에게).
export function reply(src: Entity | undefined, msg: string): void {
  if (src && src.typeId === "minecraft:player") (src as Player).sendMessage(msg);
  else world.sendMessage(msg);
}

// 명령을 보낸 플레이어. NPC 대화창 버튼이 보냈으면 그 버튼을 누른 사람이다.
export function asPlayer(src: Entity | undefined): Player | undefined {
  const player = world.getAllPlayers().find((p) => p.id === src?.id);
  if (!player) report("명령", "플레이어가 직접 입력해야 한다");
  return player;
}

// 게임 안 명령 /scriptevent __NS__:<name> [내용] 을 받으면 fn(친 사람, 내용) 을 부른다.
// 채팅 명령(chatSend)은 베타 전용이라 쓰지 않는다.
type Handler = (src: Entity | undefined, message: string) => void;
const handlers: Record<string, Handler> = {};

export function command(name: string, fn: Handler): void {
  handlers[name] = fn;
}

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (!ev.id.startsWith(NS + ":")) return;
  const fn = handlers[ev.id.slice(NS.length + 1)];
  if (!fn) return;
  try {
    fn(ev.initiator ?? ev.sourceEntity, (ev.message || "").trim());
  } catch (e) {
    report(ev.id, e);
  }
});
