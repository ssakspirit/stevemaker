// 모둠: 학생이 몇 모둠인지 학생에게 저장한다. 모둠 터와 문제판이 함께 쓴다.
import type { Player } from "@minecraft/server";
import { NS } from "./core.js";

const TEAM = `${NS}:team`;
const sources: (() => number)[] = [];

// 모둠 수만큼 자리를 만든 쪽(터, 문제판)이 그 수를 알려 준다.
export function countTeams(count: () => number): void {
  sources.push(count);
}

export const teamCount = (): number => Math.max(0, ...sources.map((count) => count()));
export const nameOfTeam = (team: number): string => `${team + 1}모둠`;

export function teamOf(player: Player): number | undefined {
  const team = player.getDynamicProperty(TEAM);
  return typeof team === "number" && team < teamCount() ? team : undefined;
}

export function setTeam(player: Player, team: number | undefined): void {
  player.setDynamicProperty(TEAM, team);
}

export function teamName(player: Player): string | undefined {
  const team = teamOf(player);
  return team === undefined ? undefined : nameOfTeam(team);
}

export function shareTeams(players: Player[]): void {
  const count = teamCount();
  if (count > 0) players.forEach((player, i) => setTeam(player, i % count));
}
