// 카메라: 대화할 때 얼굴을 비추고, 컷신에서 여러 곳을 차례로 보여 준다. 그 사람 화면만 바뀐다.
import { EasingType, InputPermissionCategory, system, world, type Player, type Vector3 } from "@minecraft/server";
import { NS, report } from "./core.js";
import { hideHud, showHud } from "./hud.js";

export interface Shot {
  from: Vector3;    // 카메라 자리
  look: Vector3;    // 바라볼 곳
  ease?: number;    // 옮겨 가는 데 걸리는 시간(초). 없으면 바로
}

export interface TimedShot extends Shot {
  seconds: number;  // 옮겨 간 뒤 머무는 시간
  text?: string;    // 그동안 화면 아래에 보일 글
}

// 카메라나 조작을 바꿔 둔 사람에게 적어 둔다. 도중에 나가도 다시 들어올 때 되돌린다.
const KEY = `${NS}:camera`;
const LOCKED = [InputPermissionCategory.Movement, InputPermissionCategory.Camera];
const playing = new Set<string>();
const skipping = new Set<string>();

export function isPlaying(player: Player): boolean {
  return playing.has(player.id);
}

// 보여 주던 장면을 그만두고 끝낸다. 되돌리는 일은 play 가 한다.
export function skipPlay(player: Player): void {
  if (playing.has(player.id)) skipping.add(player.id);
}

export function shoot(player: Player, shot: Shot): void {
  if (player.getDynamicProperty(KEY) === undefined) player.setDynamicProperty(KEY, "camera");
  player.camera.setCamera("minecraft:free", {
    location: shot.from,
    facingLocation: shot.look,
    ...(shot.ease ? { easeOptions: { easeTime: shot.ease, easeType: EasingType.InOutSine } } : {}),
  });
}

export function release(player: Player): void {
  const state = player.getDynamicProperty(KEY);
  if (state === undefined) return;
  player.camera.clear();
  if (state === "locked") for (const what of LOCKED) player.inputPermissions.setPermissionCategory(what, true);
  player.setDynamicProperty(KEY, undefined);
}

// 장면을 차례로 보여 준다. 그동안 움직일 수 없고, 끝나면 모두 되돌린다.
export async function play(player: Player, shots: TimedShot[]): Promise<void> {
  if (playing.has(player.id) || shots.length === 0) return;
  playing.add(player.id);
  const on = (): boolean => player.isValid && !skipping.has(player.id);
  try {
    hideHud(player);
    player.setDynamicProperty(KEY, "locked");
    for (const what of LOCKED) player.inputPermissions.setPermissionCategory(what, false);
    for (const shot of shots) {
      shoot(player, shot);
      for (let left = Math.round((shot.ease ?? 0) * 20); left > 0 && on(); left -= 10) await system.waitTicks(Math.min(10, left));
      for (let left = shot.seconds * 20; left > 0 && on(); left -= 10) {
        if (shot.text) player.onScreenDisplay.setActionBar(shot.text);
        await system.waitTicks(Math.min(10, left));
      }
      if (!on()) return;
    }
  } catch (e) {
    report("컷신", e);
  } finally {
    playing.delete(player.id);
    skipping.delete(player.id);
    if (player.isValid) {
      release(player);
      showHud(player);
    }
  }
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;
  try {
    release(player);
  } catch (e) {
    report("카메라 되돌리기", e);
  }
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => { playing.delete(playerId); skipping.delete(playerId); });
