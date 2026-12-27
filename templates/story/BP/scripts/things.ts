// 로봇 가르치기에 쓰는 물건표와 로봇이 판단하는 규칙. 물건을 바꾸려면 이 표와 그림(textures/entity/<ns>_card0~13)을 함께 고친다.
// 고친 뒤에는 예시를 모두 바르게 가르쳤을 때 TEST 를 다 맞히는지 꼭 확인한다. 아니면 끝낼 수 없는 활동이 된다.

export type Side = "life" | "waste";
export const SIDES: Side[] = ["life", "waste"];
export const SIDE_NAMES: Record<Side, string> = { life: "생물", waste: "쓰레기" };

// 로봇의 눈에는 이 네 가지만 보인다.
type Traits = [touch: "단단함" | "말랑함", shape: "둥긂" | "긺" | "넓적함", clear: "비침" | "안 비침", color: "수수함" | "알록달록함"];
interface Thing { name: string; side: Side; traits: Traits }

// 가르칠 때 쓰는 그림. 앞에서부터 그림 0~7
export const TEACH: Thing[] = [
  { name: "조개", side: "life", traits: ["단단함", "둥긂", "안 비침", "수수함"] },
  { name: "해파리", side: "life", traits: ["말랑함", "둥긂", "비침", "수수함"] },
  { name: "파래", side: "life", traits: ["말랑함", "넓적함", "안 비침", "수수함"] },
  { name: "말뚝망둑어", side: "life", traits: ["말랑함", "긺", "안 비침", "수수함"] },
  { name: "비닐봉지", side: "waste", traits: ["말랑함", "넓적함", "비침", "수수함"] },
  { name: "깡통", side: "waste", traits: ["단단함", "둥긂", "안 비침", "알록달록함"] },
  { name: "과자 봉지", side: "waste", traits: ["말랑함", "넓적함", "안 비침", "알록달록함"] },
  { name: "플라스틱 컵", side: "waste", traits: ["단단함", "둥긂", "비침", "수수함"] },
];

// 로봇이 나눌, 처음 보는 물건. 가르칠 때 쓰는 그림에는 없는 것들이다. 그림 8~13
export const TEST: Thing[] = [
  { name: "갯지렁이", side: "life", traits: ["말랑함", "긺", "안 비침", "수수함"] },
  { name: "유리병", side: "waste", traits: ["단단함", "긺", "비침", "알록달록함"] },
  { name: "꽃게", side: "life", traits: ["단단함", "넓적함", "안 비침", "수수함"] },
  { name: "고무공", side: "waste", traits: ["말랑함", "둥긂", "안 비침", "알록달록함"] },
  { name: "소라", side: "life", traits: ["단단함", "긺", "안 비침", "수수함"] },
  { name: "페트병", side: "waste", traits: ["단단함", "긺", "비침", "수수함"] },
];

// 학생이 가르친 것. TEACH 와 같은 차례이고, null 이면 가르치지 않았다. 틀리게 가르치면 틀린 대로 배운다.
export type Lessons = (Side | null)[];

export interface Verdict {
  side: Side | null;   // null 이면 양쪽이 똑같이 비슷해서 고르지 못했다
  like: number[];      // 가장 비슷한 예시(TEACH 의 번호). 비었으면 배운 것이 없어서 찍었다
}

const shared = (a: Thing, b: Thing): string[] => a.traits.filter((trait, i) => trait === b.traits[i]);

// 배운 예시 가운데 같은 특징이 가장 많은 것을 찾아, 그 예시와 같은 쪽으로 정한다.
export function judge(thing: Thing, lessons: Lessons): Verdict {
  let best = 0, like: number[] = [];
  TEACH.forEach((example, i) => {
    if (!lessons[i]) return;
    const same = shared(thing, example).length;
    if (same > best) like = [];
    best = Math.max(best, same);
    if (same === best) like.push(i);
  });
  if (lessons.every((lesson) => !lesson)) return { side: Math.random() < 0.5 ? "life" : "waste", like };
  const sides = new Set(like.map((i) => lessons[i]));
  return { side: sides.size === 1 ? [...sides][0] ?? null : null, like };
}

// ---- 글

export const traitsOf = (thing: Thing): string => thing.traits.join(", ");

const endsOpen = (word: string): boolean => (word.charCodeAt(word.length - 1) - 0xac00) % 28 === 0;
export const withJosa = (word: string, closed: string, open: string): string => word + (endsOpen(word) ? open : closed);

// 로봇이 왜 그렇게 나누었는가
export function reason(thing: Thing, { side, like }: Verdict, lessons: Lessons): string {
  if (like.length === 0) return "배운 것이 없어서 그냥 찍었어요";
  if (side) {
    const example = TEACH[like[0] ?? 0];
    return example ? `${withJosa(example.name, "과", "와")} 비슷해요(${shared(thing, example).join(", ") || "닮은 것이 없음"})` : "";
  }
  const pick = (want: Side): string => TEACH[like.find((i) => lessons[i] === want) ?? 0]?.name ?? "";
  return `${withJosa(pick("life"), "과", "와")} ${withJosa(pick("waste"), "을", "를")} 똑같이 닮아서 못 정했어요`;
}
