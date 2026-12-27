// 교사 메뉴: /scriptevent __NS__:teacher   (이 명령은 운영자 권한이 있어야 쳐진다. 학생은 열 수 없다)
import { system, world, type Player, type Vector3 } from "@minecraft/server";
import { ActionFormData, FormCancelationReason, ModalFormData, type FormResponse } from "@minecraft/server-ui";
import { asPlayer, command, report } from "./core.js";
import { boardCount, boardFront, boardReport, boardSummary, buildBoards, clearBoards, moveBoard } from "./boards.js";
import { buildCubes, clearCubes, cubeCount, cubeFront, cubeReport, cubeSummary, moveCube } from "./cubes.js";
import { goal, restartScore, score, setGoal } from "./fund.js";
import { ahead } from "./place.js";
import {
  buildField, clearField, hasField, isIntro, isMatching, lastResult, matchState, skipIntro, startMatch, stopMatch,
} from "./match.js";
import { buildPlots, clearPlots, closePlots, openPlots, plotCount } from "./plots.js";
import { PROBLEMS } from "./problems.js";
import { minutesAtStage, nextStage } from "./progress.js";
import { QUIZ } from "./quiz.js";
import { goalText, resetPlayer } from "./quest.js";
import { clearRoads, isRecording, startRecording, stopRecording } from "./roads.js";
import { PUZZLES } from "./shapes.js";
import { SOUNDS, addZone, removeZone, type SoundKind } from "./sounds.js";
import { nameOfTeam, setTeam, shareTeams, teamCount, teamName } from "./teams.js";
import { buildShops, clearShops, restartShop, shopCount, shopFront, shopReport, shopSummary } from "./train.js";
import { FUTURE_NAMES, choiceOf } from "./tidal.js";
import { WALL, WORD_COUNT, carvedBy } from "./words.js";

type Action = () => void | Promise<void>;
type Choice = [label: string, run: Action];

// 창 하나를 띄운다. 채팅창이 아직 닫히는 중이면 잠깐 기다렸다가 다시 연다.
async function show<T extends FormResponse>(teacher: Player, form: { show(player: Player): Promise<T> }): Promise<T | undefined> {
  for (let tries = 0; tries < 40 && teacher.isValid; tries++) {
    const answer = await form.show(teacher);
    if (answer.cancelationReason !== FormCancelationReason.UserBusy) return answer;
    await system.waitTicks(5);
  }
  return undefined;
}

// 단추 목록 창
async function menu(teacher: Player, title: string, body: string, choices: Choice[]): Promise<void> {
  const form = new ActionFormData().title(title).body(body);
  for (const [label] of choices) form.button(label);
  const answer = await show(teacher, form);
  if (answer?.selection !== undefined) await choices[answer.selection]?.[1]();
}

function summary(player: Player): string {
  const goal = goalText(player);
  const choice = choiceOf(player);
  return (goal ? `${goal.replace(/§./g, "")} · ${minutesAtStage(player)}분째` : "모두 마침")
    + (choice ? ` · 갯벌 ${FUTURE_NAMES[choice]}` : "")
    + (carvedBy(player) ? ` · 낱말 ${carvedBy(player)}/${WORD_COUNT}` : "")
    + (teamName(player) ? ` · ${teamName(player)}` : "");
}

function call(teacher: Player, players: Player[]): void {
  players.forEach((player, i) => {
    const turn = players.length === 1 ? 0 : -60 + (120 * i) / (players.length - 1);
    const at = ahead(teacher, 3 + (i % 3), turn);
    player.teleport(at, { dimension: teacher.dimension, facingLocation: teacher.getHeadLocation() });
  });
  teacher.sendMessage(`§a${players.length}명을 불렀다.`);
}

function open(teacher: Player): Promise<void> {
  const recording = isRecording(teacher);
  return menu(teacher, "교사 메뉴", "무엇을 할까요?", [
    ["학생 현황", () => students(teacher)],
    ["모두 내 앞으로 부르기", () => call(teacher, world.getAllPlayers().filter((p) => p.id !== teacher.id))],
    recording
      ? ["길 찍기 끝내기", () => teacher.sendMessage(`§a길을 저장했다. 점 ${stopRecording(teacher)}개. 이제 안내하는 빛이 이 길을 따라간다.`)]
      : ["길 찍기 시작", () => {
        startRecording(teacher);
        teacher.sendMessage("§6학생이 걸을 길을 그대로 걸어 간다. 갈림길은 돌아와서 다시 걸으면 이어진다. 다 걸으면 교사 메뉴에서 끝낸다.");
      }],
    ["찍은 길 모두 지우기", () => menu(teacher, "길 지우기", "이 차원에서 찍은 길을 모두 지웁니다. 되돌릴 수 없습니다.", [
      ["지우기", () => { clearRoads(teacher); teacher.sendMessage("찍은 길을 모두 지웠다."); }],
      ["그만두기", () => open(teacher)],
    ])],
    [`학급 점수와 모둠 터\n${score()} / ${goal()}점 · 터 ${plotCount()}개`, () => plots(teacher)],
    [`모둠 문제판\n${boardCount() ? `판 ${boardCount()}개 · 문제 ${PROBLEMS.length}개` : "아직 없음"}`, () => stations(teacher, BOARDS)],
    [`빈 틀 채우기\n${cubeCount() ? `쌓기틀 ${cubeCount()}개 · 문제 ${PUZZLES.length}개` : "아직 없음"}`, () => stations(teacher, CUBES)],
    [`모둠 대결\n${isMatching() ? "하는 중" : hasField() ? "대결장 있음" : "아직 없음"}`, () => contest(teacher)],
    [`로봇 가르치기\n${shopCount() ? `작업장 ${shopCount()}개` : "아직 없음"}`, () => shops(teacher)],
    ["배경 소리", () => sounds(teacher)],
  ]);
}

function plots(teacher: Player): Promise<void> {
  const count = plotCount();
  const say = (text: string): void => teacher.sendMessage(text);
  const body = `학급 점수 ${score()} / ${goal()}점. 낱말 하나를 새길 때마다, 모둠이 문제 하나를 풀 때마다 1점이고, 목표에 닿으면 모둠 터가 저절로 열립니다.`;
  return menu(teacher, "학급 점수와 모둠 터", body, [
    ["목표 점수 바꾸기", async () => {
      const answer = await show(teacher, new ModalFormData().title("목표 점수")
        .slider("몇 점이 되면 모둠 터를 열까요?", 1, 120, { defaultValue: Math.min(120, goal()) }));
      const value = answer?.formValues?.[0];
      if (typeof value === "number") setGoal(value);
      return plots(teacher);
    }],
    ["점수 0점부터 다시", () => { restartScore(); return plots(teacher); }],
    ...(count === 0 ? [
      ["모둠 터 만들기", () => makePlots(teacher)] satisfies Choice,
    ] : [
      ["모둠 터 모두 열기", () => openPlots()] satisfies Choice,
      ["모둠 터 모두 닫기", () => { closePlots(); say("짓는 중이던 터를 모두 닫았다. 다 지은 터는 그대로다."); }] satisfies Choice,
      share(teacher),
      ["모둠 터 치우기", () => menu(teacher, "모둠 터 치우기", "§c학생들이 지은 작품도 함께 사라집니다.§r 땅은 만들기 전 모습으로 돌아갑니다. 되돌릴 수 없습니다.", [
        ["그만두기", () => plots(teacher)],
        ["작품까지 모두 치우기", () => say(clearPlots() ? "모둠 터를 치우고 땅을 되돌렸다." : "§c터에서 너무 멀다. 가까이 가서 다시 한다.")],
      ])] satisfies Choice,
    ]),
    ["뒤로", () => open(teacher)],
  ]);
}

const share = (teacher: Player): Choice => ["학생을 모둠에 골고루 나누기", () => {
  shareTeams(world.getAllPlayers().filter((p) => p.id !== teacher.id));
  return students(teacher);
}];

// 목표 점수: 낱말 벽이 있으면 학생마다 낱말 수만큼, 문제판과 쌓기틀이 있으면 하나마다 문제 수만큼. 만든 뒤 교사에게 어떻게 정했는지 알린다.
function autoGoal(teacher: Player): string {
  const learners = Math.max(1, world.getAllPlayers().length - 1);
  const solve = boardCount() * PROBLEMS.length + cubeCount() * PUZZLES.length;
  const wall = teacher.dimension.getEntities({ type: WALL }).length > 0 || solve === 0;
  const parts = [
    ...(wall ? [`학생 ${learners}명 × 낱말 ${WORD_COUNT}개`] : []),
    ...(boardCount() ? [`문제판 ${boardCount()}개 × 문제 ${PROBLEMS.length}개`] : []),
    ...(cubeCount() ? [`쌓기틀 ${cubeCount()}개 × 문제 ${PUZZLES.length}개`] : []),
  ];
  setGoal((wall ? learners * WORD_COUNT : 0) + solve);
  return `목표는 ${parts.join(" + ")} = ${goal()}점으로 정했다.`;
}

// 모둠마다 하나씩 놓고 문제를 차례로 푸는 것(문제판, 쌓기 틀). 메뉴가 같아서 함께 쓴다.
interface Station {
  title: string;
  what: string;                         // 글에 쓸 이름. 받침이 있어야 '을'이 맞다
  intro: string;
  count: () => number;
  build: (teacher: Player, count: number) => string | undefined;
  clear: () => boolean;
  summary: (i: number) => string;
  report: (i: number) => string;
  front: (i: number) => Vector3 | undefined;
  move: (i: number, to: "next" | "start") => boolean;
}
const BOARDS: Station = {
  title: "모둠 문제판", what: "문제판", intro: "모둠마다 문제판을 하나씩 놓습니다. 보고 있는 쪽이 문제판의 위가 됩니다.",
  count: boardCount, build: buildBoards, clear: clearBoards, summary: boardSummary, report: boardReport, front: boardFront, move: moveBoard,
};
const CUBES: Station = {
  title: "빈 틀 채우기", what: "쌓기틀", intro: "모둠마다 가로세로 4칸짜리 틀을 하나씩 놓습니다. 위, 앞, 옆에서 본 모양과 부피를 보고 블록을 쌓아 채웁니다. 원래 땅은 치울 때 되돌립니다.",
  count: cubeCount, build: buildCubes, clear: clearCubes, summary: cubeSummary, report: cubeReport, front: cubeFront, move: moveCube,
};

function stations(teacher: Player, s: Station): Promise<void> {
  const count = s.count();
  if (count === 0) {
    return menu(teacher, s.title, s.intro, [
      [`${s.what} 만들기`, () => makeStations(teacher, s)],
      ["뒤로", () => open(teacher)],
    ]);
  }
  return menu(teacher, s.title, "모둠을 누르면 어느 문제에서 많이 틀렸는지 볼 수 있습니다.", [
    ...Array.from({ length: count }, (_, i): Choice => [`${nameOfTeam(i)}\n${s.summary(i)}`, () => station(teacher, s, i)]),
    share(teacher),
    ["모두 첫 문제부터 다시", () => {
      for (let i = 0; i < count; i++) s.move(i, "start");
      return stations(teacher, s);
    }],
    [`${s.what} 치우기`, () => menu(teacher, `${s.what} 치우기`, "푼 기록도 함께 사라집니다. 땅은 만들기 전 모습으로 돌아갑니다.", [
      ["그만두기", () => stations(teacher, s)],
      ["치우기", () => teacher.sendMessage(s.clear() ? `${s.what}을 치우고 땅을 되돌렸다.` : `§c${s.what}에서 너무 멀다. 가까이 가서 다시 한다.`)],
    ])],
    ["뒤로", () => open(teacher)],
  ]);
}

function station(teacher: Player, s: Station, i: number): Promise<void> {
  const move = (to: "next" | "start"): Action => () => {
    if (!s.move(i, to)) teacher.sendMessage("§c지금 움직이는 중이다. 잠시 뒤에 다시 한다.");
    return station(teacher, s, i);
  };
  return menu(teacher, `${nameOfTeam(i)} ${s.what}`, s.report(i), [
    ["여기로 가기", () => { const at = s.front(i); if (at) teacher.teleport(at); }],
    ["다음 문제로 넘기기", move("next")],
    ["첫 문제부터 다시", move("start")],
    ["뒤로", () => stations(teacher, s)],
  ]);
}

async function makeStations(teacher: Player, s: Station): Promise<void> {
  const answer = await show(teacher, new ModalFormData().title(`${s.what} 만들기`)
    .slider("모둠 수", 1, 6, { defaultValue: teamCount() || 4 }));
  const count = answer?.formValues?.[0];
  if (typeof count !== "number") return;
  const problem = s.build(teacher, count);
  teacher.sendMessage(problem ? `§c${problem}.` : `§a${s.what} ${count}개를 만들었다. ${autoGoal(teacher)}`);
}

function shops(teacher: Player): Promise<void> {
  const count = shopCount();
  if (count === 0) {
    return menu(teacher, "로봇 가르치기", "모둠마다 로봇 작업장을 하나씩 놓습니다. 로봇은 학생이 가르친 예시와 견주어 처음 보는 물건을 생물과 쓰레기로 나눕니다. 원래 땅은 치울 때 되돌립니다.", [
      ["작업장 만들기", async () => {
        const answer = await show(teacher, new ModalFormData().title("작업장 만들기").slider("모둠 수", 1, 6, { defaultValue: teamCount() || 4 }));
        const value = answer?.formValues?.[0];
        if (typeof value !== "number") return;
        const problem = buildShops(teacher, value);
        teacher.sendMessage(problem ? `§c${problem}.` : `§a로봇 작업장 ${value}개를 만들었다. 먼저 로봇을 눌러 일을 시켜 보게 한다.`);
      }],
      ["뒤로", () => open(teacher)],
    ]);
  }
  return menu(teacher, "로봇 가르치기", "모둠을 누르면 예시를 몇 개 가르쳐서 몇 개를 맞혔는지 볼 수 있습니다.", [
    ...Array.from({ length: count }, (_, i): Choice => [`${nameOfTeam(i)}\n${shopSummary(i)}`, () => shop(teacher, i)]),
    share(teacher),
    ["작업장 치우기", () => menu(teacher, "작업장 치우기", "가르친 기록도 함께 사라집니다. 땅은 만들기 전 모습으로 돌아갑니다.", [
      ["그만두기", () => shops(teacher)],
      ["치우기", () => teacher.sendMessage(clearShops() ? "로봇 작업장을 치우고 땅을 되돌렸다." : "§c작업장에서 너무 멀다. 가까이 가서 다시 한다.")],
    ])],
    ["뒤로", () => open(teacher)],
  ]);
}

function shop(teacher: Player, i: number): Promise<void> {
  return menu(teacher, `${nameOfTeam(i)} 로봇`, shopReport(i), [
    ["여기로 가기", () => { const at = shopFront(i); if (at) teacher.teleport(at); }],
    ["처음부터 다시", () => {
      if (!restartShop(i)) teacher.sendMessage("§c로봇이 일하는 중이다. 끝난 뒤에 다시 한다.");
      return shops(teacher);
    }],
    ["뒤로", () => shops(teacher)],
  ]);
}

function contest(teacher: Player): Promise<void> {
  const say = (problem: string | undefined, done?: string): void => {
    if (problem) teacher.sendMessage(`§c${problem}.`);
    else if (done) teacher.sendMessage(done);
  };
  if (isMatching()) {
    return menu(teacher, "모둠 대결", matchState(), [
      ...(isIntro() ? [["설명 건너뛰기", () => skipIntro()] satisfies Choice] : []),
      ["지금 점수로 끝내기", () => stopMatch("judge")],
      ["없던 일로 하고 멈추기", () => stopMatch("cancel")],
    ]);
  }
  const last = lastResult();
  const result: Choice[] = last ? [["지난 대결 결과", () => menu(teacher, "지난 대결 결과", last, [["뒤로", () => contest(teacher)]])]] : [];
  if (!hasField()) {
    return menu(teacher, "모둠 대결", "보고 있는 쪽 앞에 가로세로 19칸짜리 대결장을 만듭니다. 원래 땅은 치울 때 되돌립니다.", [
      ["대결장 만들기", async () => {
        let teams = teamCount();
        if (teams < 2) {
          const answer = await show(teacher, new ModalFormData().title("대결장 만들기").slider("모둠 수", 2, 6, { defaultValue: 2 }));
          const value = answer?.formValues?.[0];
          if (typeof value !== "number") return;
          teams = value;
        }
        say(buildField(teacher, teams), "§a대결장을 만들었다. 교사 메뉴의 모둠 대결에서 시작한다.");
      }],
      ...result,
      ["뒤로", () => open(teacher)],
    ]);
  }
  return menu(teacher, "모둠 대결", "문제를 보고 답 칸으로 달려가는 대결입니다. 모둠이 모두 맞히면 3점, 절반 이상이면 2점, 한 명이라도 맞히면 1점입니다.", [
    ["대결 시작", async () => {
      const answer = await show(teacher, new ModalFormData().title("대결 시작")
        .slider("문제 수", 1, QUIZ.length, { defaultValue: Math.min(5, QUIZ.length) })
        .slider("한 문제에 줄 시간(초)", 10, 40, { valueStep: 5, defaultValue: 15 })
        .toggle("나도 함께 하기", { defaultValue: world.getAllPlayers().length === 1 }));
      const [count, seconds, join] = answer?.formValues ?? [];
      if (typeof count !== "number" || typeof seconds !== "number") return;
      say(startMatch(teacher, { count, seconds, join: join === true }));
    }],
    share(teacher),
    ...result,
    ["대결장 치우기", () => say(clearField(), "대결장을 치우고 땅을 되돌렸다.")],
    ["뒤로", () => open(teacher)],
  ]);
}

async function makePlots(teacher: Player): Promise<void> {
  const answer = await show(teacher, new ModalFormData().title("모둠 터 만들기")
    .slider("모둠 수", 1, 6, { defaultValue: teamCount() || 4 })
    .slider("한 변의 길이(칸)", 5, 13, { valueStep: 2, defaultValue: 9 }));
  const [count, inner] = answer?.formValues ?? [];
  if (typeof count !== "number" || typeof inner !== "number") return;
  const problem = buildPlots(teacher, count, inner);
  if (problem) return teacher.sendMessage(`§c${problem}.`);
  teacher.sendMessage(`§a모둠 터 ${count}개를 만들었다. ${autoGoal(teacher)}`);
  if (score() >= goal()) openPlots();
}

function students(teacher: Player): Promise<void> {
  const players = world.getAllPlayers();
  const count = (f: "fill" | "keep") => players.filter((p) => choiceOf(p) === f).length;
  const body = `접속 ${players.length}명 · 갯벌 ${FUTURE_NAMES.fill} ${count("fill")}명, ${FUTURE_NAMES.keep} ${count("keep")}명\n이름을 누르면 도울 수 있어요.`;
  return menu(teacher, "학생 현황", body, [
    ...players.map((p): Choice => [`${p.name}${p.id === teacher.id ? " (나)" : ""}\n${summary(p)}`, () => student(teacher, p)]),
    ["뒤로", () => open(teacher)],
  ]);
}

function student(teacher: Player, player: Player): Promise<void> | void {
  const gone = (run: Action): Action => () => (player.isValid ? run() : teacher.sendMessage("§c그 학생은 나갔다."));
  if (!player.isValid) return gone(() => {})();
  return menu(teacher, player.name, summary(player), [
    ["다음 단계로 보내기", gone(() => {
      nextStage(player);
      player.sendMessage("§a다음 할 일로 넘어갔어요. 화면 아래를 보세요.");
      return students(teacher);
    })],
    ["내 앞으로 부르기", gone(() => call(teacher, [player]))],
    ["이 학생에게 가기", gone(() => { teacher.teleport(ahead(player, 2), { dimension: player.dimension, facingLocation: player.getHeadLocation() }); })],
    ...(teamCount() ? [["모둠 바꾸기", gone(() => menu(teacher, player.name, "어느 모둠으로 옮길까요?",
      Array.from({ length: teamCount() }, (_, i): Choice => [nameOfTeam(i), () => { setTeam(player, i); return students(teacher); }])))] satisfies Choice] : []),
    ["처음부터 다시 하게 하기", gone(() => { resetPlayer(player); return students(teacher); })],
    ["뒤로", () => students(teacher)],
  ]);
}

function sounds(teacher: Player): Promise<void> {
  const place = (kind: SoundKind): Choice => [`여기에 ${SOUNDS[kind].name} 놓기`, () => {
    addZone(teacher.dimension, teacher.location, kind);
    teacher.sendMessage(`§a이 자리 둘레 16칸에서 ${SOUNDS[kind].name}가 들린다.`);
  }];
  return menu(teacher, "배경 소리", "지금 서 있는 자리에 놓거나 지웁니다.", [
    place("sea"),
    place("forest"),
    ["여기 소리 지우기", () => {
      const name = removeZone(teacher);
      teacher.sendMessage(name ? `${name}를 지웠다.` : "여기에는 놓인 소리가 없다.");
    }],
    ["뒤로", () => open(teacher)],
  ]);
}

command("teacher", (src) => {
  const teacher = asPlayer(src);
  if (teacher) open(teacher).catch((e: unknown) => report("교사 메뉴", e));
});
