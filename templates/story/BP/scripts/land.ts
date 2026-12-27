// 땅 빌려 쓰기: 모둠 수만큼 네모난 자리를 앞쪽에 늘어놓고, 원래 땅을 저장해 두었다가 되돌린다.
import {
  BlockVolume, Direction, StructureSaveMode, world,
  type Block, type Dimension, type Player, type Vector3,
} from "@minecraft/server";

export interface Spot { x: number; z: number }                // 네모의 왼쪽 앞(좌푯값이 가장 작은) 모서리
export interface Area extends Spot { dim: string; size: number }

// 보는 쪽을 동서남북 가운데 하나로 맞춘 방향
export function facing(player: Player): { fx: number; fz: number } {
  const r = player.getRotation().y * (Math.PI / 180);
  const x = -Math.sin(r), z = Math.cos(r);
  return Math.abs(z) >= Math.abs(x) ? { fx: 0, fz: Math.sign(z) || 1 } : { fx: Math.sign(x), fz: 0 };
}

// 앞쪽에 한 줄에 셋씩 놓는다.
export function lineUp(player: Player, count: number, size: number): Spot[] {
  const { fx, fz } = facing(player);
  const front = fx + fz;
  const x = Math.floor(player.location.x), z = Math.floor(player.location.z);
  return Array.from({ length: count }, (_, i) => {
    const inRow = Math.min(3, count - Math.floor(i / 3) * 3);
    const side = Math.round(((i % 3) - (inRow - 1) / 2) * (size + 3) - size / 2);
    const far = 5 + Math.floor(i / 3) * (size + 5);
    const ahead = front > 0 ? far : -far - size + 1;
    return fz ? { x: x + side, z: z + ahead } : { x: x + ahead, z: z + side };
  });
}

// ---- 네모 안의 자리. 앞 왼쪽 모서리에서 오른쪽으로 u, 앞쪽(만들 때 보던 쪽)으로 v 칸

export interface Frame { fx: number; fz: number; y: number }  // 보던 쪽과 바닥 블록 높이

// 오른쪽 방향은 앞쪽 방향을 오른쪽으로 돌린 것이다.
function corner({ fx, fz }: Frame, spot: Spot, size: number): { x: number; z: number; rx: number; rz: number } {
  const rx = 0 - fz, rz = fx;
  return { x: spot.x + (rx + fx < 0 ? size : 0), z: spot.z + (rz + fz < 0 ? size : 0), rx, rz };
}

export function spotIn(f: Frame, spot: Spot, size: number, u: number, v: number): Vector3 {
  const c = corner(f, spot, size);
  return { x: c.x + c.rx * u + f.fx * v, y: f.y + 1, z: c.z + c.rz * u + f.fz * v };
}

export function offsetIn(f: Frame, spot: Spot, size: number, at: { x: number; z: number }): { u: number; v: number } {
  const c = corner(f, spot, size), dx = at.x - c.x, dz = at.z - c.z;
  return { u: dx * c.rx + dz * c.rz, v: dx * f.fx + dz * f.fz };
}

// ---- 겹치지 않게: 땅을 빌린 쪽이 지금 쓰는 자리를 알려 준다.

const borrowed: (() => Area[])[] = [];
export function borrows(areas: () => Area[]): void {
  borrowed.push(areas);
}

export function isFree(dim: string, spots: Spot[], size: number): boolean {
  return borrowed.flatMap((areas) => areas()).every((a) => a.dim !== dim || spots.every((s) =>
    s.x >= a.x + a.size || a.x >= s.x + size || s.z >= a.z + a.size || a.z >= s.z + size));
}

// 네 모서리가 모두 불러온 지형 안에 있는가
export function isLoaded(dimension: Dimension, spot: Spot, y: number, size: number): boolean {
  const last = size - 1;
  return [[0, 0], [last, 0], [0, last], [last, last]].every(([dx = 0, dz = 0]) =>
    dimension.getBlock({ x: spot.x + dx, y, z: spot.z + dz }) !== undefined);
}

// ---- 저장하고 되돌리기

export function keepLand(id: string, dimension: Dimension, a: Vector3, b: Vector3): void {
  if (world.structureManager.get(id)) world.structureManager.delete(id);
  world.structureManager.createFromWorld(id, dimension, a, b, { includeEntities: false, saveMode: StructureSaveMode.World });
}

export function restoreLand(id: string, dimension: Dimension, a: Vector3): void {
  if (!world.structureManager.get(id)) return;
  world.structureManager.place(id, dimension, a);
  world.structureManager.delete(id);
}

export function ring(dimension: Dimension, spot: Spot, y: number, size: number, block: string): void {
  const a = { x: spot.x, y, z: spot.z }, b = { x: spot.x + size - 1, y, z: spot.z + size - 1 };
  for (const [from, to] of [
    [a, { ...b, z: a.z }], [{ ...a, z: b.z }, b],
    [a, { ...b, x: a.x }], [{ ...a, x: b.x }, b],
  ] as const) dimension.fillBlocks(new BlockVolume(from, to), block);
}

// ---- 블록을 놓을 자리

const SIDE: Record<Direction, Vector3> = {
  [Direction.Up]: { x: 0, y: 1, z: 0 }, [Direction.Down]: { x: 0, y: -1, z: 0 },
  [Direction.North]: { x: 0, y: 0, z: -1 }, [Direction.South]: { x: 0, y: 0, z: 1 },
  [Direction.East]: { x: 1, y: 0, z: 0 }, [Direction.West]: { x: -1, y: 0, z: 0 },
};

export function placing(block: Block, face: Direction): Vector3 {
  const { x, y, z } = block.location, side = SIDE[face];
  return { x: x + side.x, y: y + side.y, z: z + side.z };
}
