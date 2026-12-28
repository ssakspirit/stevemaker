// __TITLE__ — 스크립트 진입점. 고친 뒤 sm.py build 를 하면 게임이 읽는 main.js 가 된다.
// 게임 안 확인: /scriptevent __NS__:diag  (또는 /function __NS__/info)
import { BUILD, NS, command, lastError, reply } from "./core.js";
import "./pick.js";
import "./quest.js";
import "./teacher.js";

command("diag", (src) => {
  reply(src, `§a[${NS}] 스크립트 동작 중 — ${BUILD}` + (lastError ? `\n§c마지막 오류: ${lastError}` : ""));
});

// 이 아래에 기능을 넣는다. 기능마다 파일(.ts)을 나누고 여기서 import 한다. 불러올 때 이름은 "./파일.js" 로 쓴다.
// 파일 맨 바깥에서는 world 를 만질 수 없다(2.x). 월드를 만지는 초기화는
// world.afterEvents.worldLoad.subscribe(() => { ... }) 안에 넣고 try/catch 로 감싸 report(...) 로 오류를 남긴다.
