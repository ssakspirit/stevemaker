// 기기마다 다른 조작 안내. 학생이 마지막으로 쓴 기기에 맞는 말을 고른다.
import { InputMode, type Player } from "@minecraft/server";

const WORDS: Record<InputMode, string> = {
  [InputMode.Touch]: "손가락으로 톡 눌러요",
  [InputMode.KeyboardAndMouse]: "마우스 오른쪽 단추로 눌러요",
  [InputMode.Gamepad]: "왼쪽 방아쇠(LT)를 눌러요",
  [InputMode.MotionController]: "단추로 눌러요",
};

export const howToPress = (player: Player): string => WORDS[player.inputInfo.lastInputModeUsed] ?? "눌러요";
