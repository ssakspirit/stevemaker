// 쌓기틀에 나올 문제와 맞았는지 보는 규칙. 이 표만 바꾸면 다른 활동이 된다.
// 모양(Plan)은 위에서 내려다본 그림처럼 적는다. 윗줄이 뒤쪽, 아랫줄이 앞쪽이고, 수는 그 칸에 쌓은 블록 수(0~4)다.
// 고친 뒤에는 답이 정말 있는지, 답이 하나인지 여럿인지 세어 보고 글을 맞춘다.
export const GRID = 4; // 틀의 한 변과 높이. 바꾸면 cubes.ts 의 자리도 바꾼다

type Plan = readonly [string, string, string, string];
export type Heights = number[];  // 칸마다 쌓은 수. 앞줄 왼쪽부터 오른쪽으로, 앞에서 뒤로

interface Base { text: string; hint: string; start?: Plan }  // start: 처음부터 쌓여 있고 뺄 수 없는 블록
export type Puzzle = Base & (
  | { kind: "numbers"; shape: Plan }                 // 바닥에 적힌 수대로 쌓는다
  | { kind: "views"; shape: Plan; count?: number }   // 위, 앞, 옆에서 본 모양이 shape 와 같으면 된다. count 가 있으면 블록 수도 같아야 한다(가장 적은 수)
  | { kind: "box"; volume: number; near: string }    // 부피가 volume 인 직육면체. near 는 직육면체인데 부피가 다를 때 할 말
);

export const PUZZLES: Puzzle[] = [
  {
    kind: "numbers", shape: ["0000", "0120", "0310", "0000"],
    text: "바닥에 적힌 수만큼 블록을 쌓아요",
    hint: "바닥의 수는 그 칸에 쌓을 블록의 수예요",
  },
  {
    kind: "views", shape: ["0000", "3000", "1000", "1210"],
    text: "위, 앞, 옆에서 본 모양이 그림과 같게 쌓아요",
    hint: "파란 바닥에만 쌓아요. 벽의 그림은 그쪽에서 본 가장 높은 층이에요",
  },
  {
    kind: "views", shape: ["0000", "0210", "0130", "0000"],
    text: "본 모양이 그림과 같게 쌓아요. 답이 여럿이에요",
    hint: "앞에서 본 줄과 옆에서 본 줄을 하나씩 견주어 보아요",
  },
  {
    kind: "views", shape: ["0000", "1210", "2130", "1100"], count: 12,
    text: "본 모양이 그림과 같게, 블록을 가장 적게 써서 쌓아요",
    hint: "높은 블록 하나가 앞과 옆의 그림을 함께 채울 수 있어요",
  },
  {
    kind: "box", volume: 24, near: "직육면체는 맞아요. 부피를 다시 세어 봐요",
    text: "블록 하나의 부피가 1일 때, 부피가 24인 직육면체를 쌓아요",
    hint: "한 층에 몇 개씩 몇 층을 쌓으면 24개가 될까요?",
  },
  {
    kind: "box", volume: 27, near: "직육면체는 맞아요. 가장 작은 정육면체인지 봐요",
    start: ["0000", "2100", "1000", "3210"],
    text: "보라색 블록에 더 쌓아서 가장 작은 정육면체를 만들어요",
    hint: "정육면체는 가로, 세로, 높이가 같아요. 가장 긴 쪽이 몇 칸인가요?",
  },
];

export const heights = (plan: Plan | undefined): Heights =>
  plan ? [...plan].reverse().flatMap((row) => [...row].map(Number)) : Array<number>(GRID * GRID).fill(0);

export interface Views { top: boolean[]; front: number[]; side: number[] }

// 위(칸마다 블록이 있는가), 앞(왼쪽부터 줄마다 가장 높은 층), 옆(오른쪽 옆에서 볼 때 왼쪽, 곧 앞줄부터)에서 본 모양
export function viewsOf(h: Heights): Views {
  const line = [...Array(GRID).keys()];
  return {
    top: h.map((n) => n > 0),
    front: line.map((u) => Math.max(...line.map((v) => h[v * GRID + u] ?? 0))),
    side: line.map((v) => Math.max(...line.map((u) => h[v * GRID + u] ?? 0))),
  };
}

export const countOf = (h: Heights): number => h.reduce((sum, n) => sum + n, 0);

// 빈틈없는 직육면체인가
export function isBox(h: Heights): boolean {
  const used = h.flatMap((n, i) => (n ? [{ n, u: i % GRID, v: Math.floor(i / GRID) }] : []));
  const span = (values: number[]): number => Math.max(...values) - Math.min(...values) + 1;
  return used.length > 0 && used.every(({ n }) => n === used[0]?.n)
    && span(used.map((c) => c.u)) * span(used.map((c) => c.v)) === used.length;
}

// 틀린 곳: 칸 번호, 앞에서 본 줄, 옆에서 본 줄
export interface Marks { cells: number[]; front: number[]; side: number[] }
export interface Verdict { right: boolean; say: string; marks: Marks }

const differ = <T>(a: T[], b: T[]): number[] => a.flatMap((n, i) => (n === b[i] ? [] : [i]));

export function judge(puzzle: Puzzle, h: Heights): Verdict {
  const marks: Marks = { cells: [], front: [], side: [] };
  if (puzzle.kind === "box") {
    if (!isBox(h)) return { right: false, say: "아직 직육면체가 아니에요", marks };
    const right = countOf(h) === puzzle.volume;
    return { right, say: right ? "" : puzzle.near, marks };
  }
  const want = heights(puzzle.shape);
  if (puzzle.kind === "numbers") {
    marks.cells = differ(h, want);
    return { right: marks.cells.length === 0, say: `수가 다른 칸이 ${marks.cells.length}개 있어요`, marks };
  }
  const a = viewsOf(h), b = viewsOf(want);
  marks.cells = differ(a.top, b.top);
  marks.front = differ(a.front, b.front);
  marks.side = differ(a.side, b.side);
  const wrong = [marks.cells.length ? "위" : "", marks.front.length ? "앞" : "", marks.side.length ? "옆" : ""].filter(Boolean);
  if (wrong.length) return { right: false, say: `${wrong.join(", ")}에서 본 모양이 달라요`, marks };
  const right = puzzle.count === undefined || countOf(h) === puzzle.count;
  return { right, say: right ? "" : `본 모양은 모두 맞아요!\n그런데 ${countOf(h)}개보다 적게 쓸 수 있어요`, marks };
}
