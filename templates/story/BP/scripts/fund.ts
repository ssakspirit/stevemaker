// 학급 점수: 학생마다 한 일이 하나로 모인다. 목표에 닿으면 모둠 터가 열린다.
import { world, type Player, type World } from "@minecraft/server";
import { NS } from "./core.js";

const SCORE = `${NS}:score`;
const GOAL = `${NS}:score_goal`;
const ROUND = `${NS}:score_round`;  // 점수를 처음부터 다시 셀 때마다 오른다
const GIVEN = `${NS}:score_given`;  // 이번 판에 보탠 점수 "<판>:<점수>". 다시 해도 두 번 세지 않는다

const number = (key: string, none: number): number => {
  const saved = world.getDynamicProperty(key);
  return typeof saved === "number" ? saved : none;
};
export const score = (): number => number(SCORE, 0);
export const goal = (): number => number(GOAL, 3);
export const setGoal = (value: number): void => world.setDynamicProperty(GOAL, value);

export function restartScore(): void {
  world.setDynamicProperty(ROUND, number(ROUND, 0) + 1);
  world.setDynamicProperty(SCORE, 0);
}

// 지금까지 이룬 것이 total 이다. 처음 이룬 만큼만 보탠다. 이번에 목표에 닿았으면 true
// 학생이 한 일은 학생에게, 모둠이 한 일은 world 에 이름(what)을 붙여 적어 둔다.
export function contribute(who: Player | World, total: number, what = ""): boolean {
  const key = GIVEN + what;
  const round = number(ROUND, 0);
  const saved = who.getDynamicProperty(key);
  const [savedRound, savedCount] = typeof saved === "string" ? saved.split(":").map(Number) : [];
  const more = total - (savedRound === round ? savedCount ?? 0 : 0);
  if (more <= 0) return false;
  const before = score();
  who.setDynamicProperty(key, `${round}:${total}`);
  world.setDynamicProperty(SCORE, before + more);
  return before < goal() && before + more >= goal();
}
