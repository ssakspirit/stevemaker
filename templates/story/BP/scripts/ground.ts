// 바닥 찾기: 그 자리에서 발을 디딜 높이. 반 블록과 계단은 실제 윗면 높이를 돌려준다.
import { LocationInUnloadedChunkError, LocationOutOfWorldBoundariesError, system, type Dimension, type Vector3 } from "@minecraft/server";

const UP = 3;     // 위로는 몇 칸까지 빈 곳을 찾는가(지붕 위로 올라가지 않게 조금만)
const DOWN = 12;  // 아래로는 몇 칸까지 바닥을 찾는가

// 같은 자리를 되풀이해 재지 않도록 1초 동안 기억한다. 반 칸 단위로 나눈다(계단은 반 칸마다 높이가 다르다).
let known = new Map<string, number | undefined>();
let fresh = 0;

// at 의 높이에서 가장 가까운 바닥. climb 칸보다 더 올라가야 하면(벽) undefined
export function floorAt(dimension: Dimension, at: Vector3, climb: number): number | undefined {
  if (system.currentTick >= fresh) {
    known = new Map();
    fresh = system.currentTick + 20;
  }
  const cell = Math.floor(at.y + 0.01);
  const key = `${dimension.id}|${Math.floor(at.x * 2)}|${cell}|${Math.floor(at.z * 2)}`;
  if (!known.has(key)) known.set(key, measure(dimension, at.x, cell, at.z));
  const floor = known.get(key);
  return floor !== undefined && floor - at.y <= climb ? floor : undefined;
}

function measure(dimension: Dimension, x: number, cell: number, z: number): number | undefined {
  try {
    for (let y = cell; y <= cell + UP; y++) {
      const block = dimension.getBlock({ x, y, z });
      if (!block) return undefined; // 불러오지 않은 곳
      if (!block.isAir) continue;
      // 물은 수면을, 풀이나 꽃은 그 아래 땅을 바닥으로 본다.
      const hit = dimension.getBlockFromRay({ x, y: y + 0.5, z }, { x: 0, y: -1, z: 0 },
        { includeLiquidBlocks: true, includePassableBlocks: false, maxDistance: DOWN });
      if (!hit) return undefined;
      const top = hit.faceLocation.y;
      return hit.block.location.y + (top > 0 && top <= 1 ? top : 1);
    }
    return undefined;
  } catch (e) {
    if (e instanceof LocationInUnloadedChunkError || e instanceof LocationOutOfWorldBoundariesError) return undefined;
    throw e;
  }
}
