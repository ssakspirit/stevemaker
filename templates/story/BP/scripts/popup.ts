// 구석 알림: 오른쪽 위에서 그림과 두 줄 글이 미끄러져 들어왔다 나간다. 화면 가운데 큰 글씨(타이틀)는 가리지 않는다.
// 표시(MARK)로 시작하는 타이틀을 ui/hud_screen.json 이 알아보고 가운데 대신 구석에 그린다.
import type { Player } from "@minecraft/server";

const MARK = "~!";

export function popup(player: Player, title: string, line: string): void {
  player.onScreenDisplay.setTitle(MARK + title, { subtitle: line, fadeInDuration: 10, stayDuration: 50, fadeOutDuration: 10 });
}
