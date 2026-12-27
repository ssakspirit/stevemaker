// 기기마다 다른 조작 안내. 학생이 마지막으로 쓴 기기에 맞는 말을 고른다.
import { InputMode, type Player } from "@minecraft/server";

const WORDS: Record<InputMode, string> = {
  [InputMode.Touch]: "손가락으로 톡 눌러요",
  [InputMode.KeyboardAndMouse]: "마우스 오른쪽 단추로 눌러요",
  [InputMode.Gamepad]: "왼쪽 방아쇠(LT)를 눌러요",
  [InputMode.MotionController]: "단추로 눌러요",
};

export const howToPress = (player: Player): string => WORDS[player.inputInfo.lastInputModeUsed] ?? "눌러요";

const STACK: Record<InputMode, string> = {
  [InputMode.Touch]: "톡 누르면 쌓기, 꾹 누르면 빼기",
  [InputMode.KeyboardAndMouse]: "오른쪽 단추로 쌓기, 왼쪽 단추로 빼기",
  [InputMode.Gamepad]: "LT 로 쌓기, RT 로 빼기",
  [InputMode.MotionController]: "단추로 쌓고 빼기",
};

export const howToStack = (player: Player): string => STACK[player.inputInfo.lastInputModeUsed] ?? "눌러서 쌓기";
