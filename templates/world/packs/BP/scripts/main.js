// __TITLE__ — 스크립트 진입점.
// 게임 안 확인: /scriptevent __NS__:diag  (또는 /function __NS__/info)
import { BUILD, NS, command, lastError, reply } from "./core.js";

command("diag", (src) => {
  reply(src, `§a[${NS}] 스크립트 동작 중 — ${BUILD}` + (lastError ? `\n§c마지막 오류: ${lastError}` : ""));
});

// 이 아래에 월드의 기능을 넣는다. 기능마다 파일을 나누고 여기서 import 한다.
// 스크립트가 불러와진 직후에는 월드가 준비되지 않았을 수 있다 — 월드를 만지는 초기화는
// system.runTimeout(fn, 20) 으로 늦추고 try/catch 안에서 report(...) 로 오류를 남긴다.
