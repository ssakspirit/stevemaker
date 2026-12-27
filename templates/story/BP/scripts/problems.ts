// 문제판에 나올 문제. 이 표만 바꾸면 다른 문제판이 된다. 칸은 [가로, 세로] 로 적고 1부터 6까지다.
export type Cell = readonly [across: number, up: number];
export const SIZE = 6; // 한 변의 칸 수. 바꾸면 테두리 숫자 그림(textures/entity/<ns>_rim.png)과 모형도 바꾼다

export interface Problem {
  text: string;            // 화면 아래에 한 줄로 나온다
  hint: string;            // 틀렸을 때 나온다. 답을 바로 알려 주지 않는다
  start: Cell;             // 로봇이 서 있는 칸
  answers: Cell[];         // 이 가운데 하나를 누르면 맞다
  yellow?: Cell[];         // 문제에서 가리키는 칸
}

export const PROBLEMS: Problem[] = [
  {
    text: "로봇을 (3, 5)로 옮겨요. 칸을 누르면 가요",
    hint: "앞의 수는 오른쪽으로, 뒤의 수는 위쪽으로 세어요",
    start: [1, 1], answers: [[3, 5]],
  },
  {
    text: "로봇을 (6, 2)로 옮겨요",
    hint: "(6, 2)와 (2, 6)은 다른 칸이에요. 앞의 수가 가로예요",
    start: [3, 5], answers: [[6, 2]],
  },
  {
    text: "로봇이 있는 칸에서 오른쪽으로 3칸, 위로 1칸 간 곳은?",
    hint: "로봇이 서 있는 칸은 빼고, 다음 칸부터 세어요",
    start: [2, 2], answers: [[5, 3]],
  },
  {
    text: "노란 칸이 (1, 2), (2, 3), (3, 4)로 이어져요. 다음 칸은?",
    hint: "가로와 세로의 수가 얼마씩 커지는지 보아요",
    start: [6, 1], answers: [[4, 5]], yellow: [[1, 2], [2, 3], [3, 4]],
  },
  {
    text: "문제판을 왼쪽과 오른쪽으로 반 접으면 노란 칸과 만나는 칸은?",
    hint: "접는 선은 가로 3과 4 사이에 있어요. 선에서 몇 칸 떨어졌나요?",
    start: [1, 1], answers: [[5, 4]], yellow: [[2, 4]],
  },
  {
    text: "가로와 세로의 수를 더하면 10이 되는 칸은? 답이 여럿이에요",
    hint: "6보다 큰 수는 없어요. 6과 몇을 더하면 10일까요?",
    start: [3, 3], answers: [[4, 6], [5, 5], [6, 4]],
  },
];
