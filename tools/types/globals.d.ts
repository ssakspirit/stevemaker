// 게임의 스크립트 엔진이 주는 전역 가운데 @minecraft/* 타입 정의에 없는 것.
// 브라우저(DOM)나 Node 의 타입을 통째로 넣으면 게임에 없는 window, setTimeout, fetch 같은 것까지 통과해 버리므로 필요한 것만 적는다.
declare const console: {
  log(...data: unknown[]): void;
  info(...data: unknown[]): void;
  warn(...data: unknown[]): void;
  error(...data: unknown[]): void;
};
