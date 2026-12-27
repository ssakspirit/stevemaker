// 진행 상황. 학생마다 따로 월드에 저장된다.
import type { Player } from "@minecraft/server";
import { NS } from "./core.js";

export const ISLANDS = ["jeju", "ulleung", "dokdo"] as const;
export type Island = (typeof ISLANDS)[number];

// 만남 → 표지판 찾기 → 돌아가기 → 마침
const STAGES = ["meet", "signs", "back", "done"] as const;
export type Stage = (typeof STAGES)[number];

const STAGE = `${NS}:stage`;
const FOUND = `${NS}:found`;

export function stageOf(player: Player): Stage {
  const saved = player.getDynamicProperty(STAGE);
  return STAGES.find((s) => s === saved) ?? "meet";
}

export function foundBy(player: Player): Island[] {
  const saved = player.getDynamicProperty(FOUND);
  const names = typeof saved === "string" ? saved.split(",") : [];
  return ISLANDS.filter((i) => names.includes(i));
}

export function setStage(player: Player, stage: Stage): void {
  player.setDynamicProperty(STAGE, stage);
  if (stage === "meet" || stage === "signs") player.setDynamicProperty(FOUND, undefined);
}

// 표지판을 읽었다. 새로 찾은 것이면 true. 다 찾으면 다음 단계로 넘어간다.
export function markFound(player: Player, island: Island): boolean {
  const found = foundBy(player);
  if (stageOf(player) !== "signs" || found.includes(island)) return false;
  found.push(island);
  player.setDynamicProperty(FOUND, found.join(","));
  if (found.length === ISLANDS.length) setStage(player, "back");
  return true;
}
