// 자리 잡기: 보는 방향 앞쪽의 땅을 찾는다.
import type { Player, Vector3 } from "@minecraft/server";

// 보는 방향에서 turn 도 돌린 쪽으로 far 칸 앞. 땅 높이는 플레이어 높이에서 가까운 곳부터 찾는다.
export function ahead(player: Player, far: number, turn = 0): Vector3 {
  const yaw = ((player.getRotation().y + turn) * Math.PI) / 180;
  const at = { x: player.location.x - Math.sin(yaw) * far, y: Math.floor(player.location.y), z: player.location.z + Math.cos(yaw) * far };
  for (const dy of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
    const here = { ...at, y: at.y + dy };
    if (player.dimension.getBlock(here)?.isAir && player.dimension.getBlock({ ...here, y: here.y - 1 })?.isAir === false) return here;
  }
  const top = player.dimension.getTopmostBlock({ x: at.x, z: at.z });
  return top ? { ...at, y: top.location.y + 1 } : at;
}
