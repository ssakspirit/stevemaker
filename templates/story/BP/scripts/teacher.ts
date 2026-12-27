// 교사 메뉴: /scriptevent __NS__:teacher   (이 명령은 운영자 권한이 있어야 쳐진다. 학생은 열 수 없다)
import { system, world, type Player } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { asPlayer, command, report } from "./core.js";
import { ahead } from "./place.js";
import { minutesAtStage, nextStage } from "./progress.js";
import { goalText, resetPlayer } from "./quest.js";
import { clearRoads, isRecording, startRecording, stopRecording } from "./roads.js";
import { SOUNDS, addZone, removeZone, type SoundKind } from "./sounds.js";
import { FUTURE_NAMES, choiceOf } from "./tidal.js";

type Action = () => void | Promise<void>;
type Choice = [label: string, run: Action];

// 단추 목록 창 하나. 채팅창이 아직 닫히는 중이면 잠깐 기다렸다가 다시 연다.
async function menu(teacher: Player, title: string, body: string, choices: Choice[]): Promise<void> {
  const form = new ActionFormData().title(title).body(body);
  for (const [label] of choices) form.button(label);
  for (let tries = 0; tries < 40 && teacher.isValid; tries++) {
    const answer = await form.show(teacher);
    if (answer.cancelationReason === FormCancelationReason.UserBusy) {
      await system.waitTicks(5);
      continue;
    }
    if (answer.selection !== undefined) await choices[answer.selection]?.[1]();
    return;
  }
}

function summary(player: Player): string {
  const goal = goalText(player);
  const choice = choiceOf(player);
  return (goal ? `${goal.replace(/§./g, "")} · ${minutesAtStage(player)}분째` : "모두 마침")
    + (choice ? ` · 갯벌 ${FUTURE_NAMES[choice]}` : "");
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
    ["배경 소리", () => sounds(teacher)],
  ]);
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
