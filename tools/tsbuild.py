#!/usr/bin/env python3
"""BP/scripts 의 TypeScript 를 검사하고, 같은 자리에 게임이 읽는 .js 를 만든다. sm.py 의 check(검사만)와 build 가 쓴다.

.ts 가 없는 팩에서는 아무 일도 하지 않는다(JavaScript 로만 쓴 팩은 그대로 둔다).
만든 .js 의 첫 줄에는 표시(MARK)가 있다. 표시가 없는 .js 는 사람이 쓴 것이므로 덮어쓰지 않는다.
스크립트의 __SM_BUILD__ 는 '팩 버전 · 빌드 시각' 이 된다. 게임이 옛 스크립트를 붙들고 있는지 확인하기 위한 것이다.

타입 정의(@minecraft/server 등)와 tsc 는 node_modules 에 있다. 도구가 있는 폴더의 것이 package.json 과 맞으면 그것을 쓰고
(Claude Code 는 플러그인을 설치할 때 받아 둔다), 아니면 데이터 폴더의 것을 쓴다(sm.py setup). 데이터 폴더는 환경 변수
STEVEMAKER_DATA 로 받는다(sm.py --data). 플러그인 폴더는 업데이트 때 바뀌므로 따로 둔다.
"""
import json
import os
import shutil
import subprocess
import tempfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MARK = "// stevemaker 가 만든 파일. 고치지 말 것 — 원본: "
BUILD_TOKEN = "__SM_BUILD__"


def data_dir():
    return Path(os.environ.get("STEVEMAKER_DATA") or ROOT)


def modules_dir():
    bundled = ROOT / "node_modules"
    return data_dir() / "node_modules" if setup_problems(bundled) else bundled


def tsc_path(modules):
    return modules / ".bin" / ("tsc.cmd" if os.name == "nt" else "tsc")


def ts_files(bp):
    sdir = Path(bp) / "scripts"
    if not sdir.is_dir():
        return []
    return sorted(p for p in sdir.rglob("*.ts") if not p.name.endswith(".d.ts"))


def is_generated(js):
    try:
        return js.read_bytes().decode("utf-8-sig", "replace").startswith(MARK)
    except OSError:
        return False


def stale(bp):
    """build 를 해야 게임에 반영되는 .ts 와, 원본이 없어진 .js."""
    old = []
    for ts in ts_files(bp):
        js = ts.with_suffix(".js")
        if not js.is_file() or js.stat().st_mtime < ts.stat().st_mtime:
            old.append(ts)
    orphans = [js for js in sorted((Path(bp) / "scripts").rglob("*.js"))
               if is_generated(js) and not js.with_suffix(".ts").is_file()]
    return old, orphans


def build_stamp(bp):
    try:
        header = json.loads((bp / "manifest.json").read_bytes().decode("utf-8-sig"))["header"]
        version = ".".join(str(n) for n in header["version"])
    except (OSError, ValueError, KeyError, TypeError):
        version = "?"
    return f"v{version} · {datetime.now():%m-%d %H:%M}"


def installed_version(module, modules=None):
    try:
        return json.loads(((modules or modules_dir()) / module / "package.json").read_text(encoding="utf-8"))["version"]
    except (OSError, ValueError, KeyError):
        return None


def setup_problems(modules):
    """package.json 이 요구하는 버전과 다르게 설치된 것. 플러그인을 업데이트한 뒤 옛 타입 정의로 검사하는 일을 막는다."""
    want = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["devDependencies"]
    found = [(name, ver, installed_version(name, modules)) for name, ver in want.items()]
    problems = [f"{name} {ver} 필요, {have or '설치 안 됨'}" for name, ver, have in found if have != ver]
    if not problems and not tsc_path(modules).is_file():
        problems.append("tsc 실행 파일이 없음")
    return problems


def version_notes(bp):
    """manifest 가 선언한 모듈 버전과 설치된 타입 정의의 버전이 다르면 알려 준다(없는 API 를 놓치거나 있는 API 를 막는다)."""
    notes = []
    try:
        man = json.loads((Path(bp) / "manifest.json").read_bytes().decode("utf-8-sig"))
    except (OSError, ValueError):
        return notes
    for dep in man.get("dependencies") or []:
        name, want = dep.get("module_name"), str(dep.get("version", ""))
        if not name:
            continue
        have = installed_version(name)
        if have is None:
            notes.append(f"{name}: 타입 정의가 설치되지 않았다(stevemaker 의 package.json 에 넣고 sm.py setup)")
        elif have != want:
            notes.append(f"{name}: manifest 는 {want}, 설치된 타입 정의는 {have} — 타입 검사가 다른 버전 기준이다")
    return notes


def compile_ts(bp, emit):
    """BP/scripts 의 .ts 를 검사(emit=False)하거나 컴파일(emit=True)한다. 반환: (종료 코드, 출력)."""
    bp = Path(bp).resolve()
    files = ts_files(bp)
    if not files:
        return 0, ""
    modules = modules_dir()
    problems = setup_problems(modules)
    if problems:
        return 1, f"TypeScript 준비가 안 됐다({'; '.join(problems)}). sm.py setup 을 실행한다(Node.js 필요)."
    scripts = bp / "scripts"
    handmade = [f.with_suffix(".js") for f in files if f.with_suffix(".js").is_file() and not is_generated(f.with_suffix(".js"))]
    if handmade:
        names = ", ".join(f.relative_to(bp).as_posix() for f in handmade)
        return 1, f"사람이 쓴 .js 와 이름이 같은 .ts 가 있다: {names}. 내용을 .ts 로 옮긴 뒤 그 .js 를 지운다(덮어쓰지 않았다)."
    tmp = Path(tempfile.mkdtemp(prefix="sm-tsc-"))
    try:
        # 결과는 따로 받아서 옮긴다. outDir 을 원본 폴더로 주면 tsc 가 그 폴더를 통째로 검사에서 빼 버린다.
        out_dir = tmp / "out"
        config = {
            "extends": (ROOT / "tsconfig.json").as_posix(),
            "compilerOptions": {
                "noEmit": not emit,
                "rootDir": scripts.as_posix(),
                "outDir": out_dir.as_posix(),
                # 팩이 어디에 있어도 타입 정의를 찾도록 자리를 알려 준다.
                "paths": {"@minecraft/*": [(modules / "@minecraft").as_posix() + "/*"]},
            },
            "include": [scripts.as_posix() + "/**/*.ts", (ROOT / "tools" / "types").as_posix() + "/*.d.ts"],
        }
        cfg = tmp / "tsconfig.json"
        cfg.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
        run = subprocess.run([str(tsc_path(modules)), "-p", str(cfg), "--pretty", "false", "--listFiles"],
                             capture_output=True, text=True, encoding="utf-8", errors="replace")
        # --listFiles 가 찍은 파일 목록과 진단을 가른다. 원본이 검사 대상에서 빠졌는데 '통과'로 나오는 일을 막는다.
        seen, lines = set(), []
        for line in (run.stdout + run.stderr).splitlines():
            s = line.strip()
            if s and Path(s).is_absolute() and Path(s).is_file():
                seen.add(os.path.normcase(os.path.normpath(s)))
            elif s:
                lines.append(line)
        missed = [f for f in files if os.path.normcase(os.path.normpath(str(f))) not in seen]
        if missed:
            names = ", ".join(f.relative_to(bp).as_posix() for f in missed)
            return 1, "\n".join(lines + [f"tsc 가 검사하지 않은 파일이 있다: {names}"])
        if run.returncode == 0 and emit:
            rels = [f.relative_to(scripts) for f in files]
            absent = [r.as_posix() for r in rels if not (out_dir / r.with_suffix(".js")).is_file()]
            if absent:
                return 1, f"컴파일 결과가 없다: {', '.join(absent)}"
            stamp = build_stamp(bp)
            for rel in rels:
                js = (out_dir / rel.with_suffix(".js")).read_text(encoding="utf-8").replace(BUILD_TOKEN, stamp)
                (scripts / rel.with_suffix(".js")).write_bytes(f"{MARK}{rel.name}\n{js}".encode("utf-8"))
        return run.returncode, "\n".join(lines)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def report(bp, emit):
    files = ts_files(bp)
    if not files:
        return 0
    for note in version_notes(bp):
        print(f"참고  {note}")
    code, out = compile_ts(bp, emit)
    if out:
        print(out)
    if code:
        print(f"타입 검사: 실패 (.ts {len(files)}개)")
        return 1
    print(f"타입 검사: 통과 (.ts {len(files)}개)" + (" → .js 를 만듦" if emit else ""))
    if not emit:
        old, orphans = stale(bp)
        if old:
            print(f"참고  아직 게임에 반영되지 않은 .ts {len(old)}개 — sm.py build")
        for js in orphans:
            print(f"참고  원본 .ts 가 없는 .js: {js.relative_to(bp).as_posix()}")
    return 0
