#!/usr/bin/env python3
"""TypeScript 를 JavaScript 로 바꾼다. Regolith 필터이자 sm.py check 의 타입 검사.

  Regolith 필터로:  작업 폴더(.regolith/tmp)의 BP/scripts/**/*.ts 를 컴파일해 같은 자리에 .js 를 만들고 .ts 를 지운다.
  직접:             python tsbuild.py --check <BP 폴더>   타입만 검사한다(파일을 만들지 않는다)

.ts 파일이 없는 팩에서는 아무 일도 하지 않으므로 JavaScript 로만 쓴 팩에도 그대로 둘 수 있다.
타입 정의(@minecraft/server 등)와 tsc 는 node_modules 에 있다. 도구가 있는 폴더의 것이 package.json 과 맞으면 그것을 쓰고
(Claude Code 는 플러그인을 설치할 때 받아 둔다), 아니면 데이터 폴더의 것을 쓴다(sm.py setup). 데이터 폴더는 환경 변수
STEVEMAKER_DATA 로 받는다(sm.py --data). 플러그인 폴더는 업데이트 때 바뀌므로 따로 둔다.
타입 오류가 하나라도 있으면 종료 코드 1 → Regolith 가 내보내기를 멈춘다.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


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
            for f in files:
                rel = f.relative_to(scripts).with_suffix(".js")
                if not (out_dir / rel).is_file():
                    return 1, f"컴파일 결과가 없다: {rel.as_posix()}"
                (scripts / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(out_dir / rel, scripts / rel)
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
    print(f"타입 검사: 통과 (.ts {len(files)}개)" + (" → .js 로 컴파일" if emit else ""))
    return 0


def main(argv):
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
    if argv[:1] == ["--check"]:
        return report(Path(argv[1]), emit=False)
    bp = Path("BP")
    files = ts_files(bp)
    code = report(bp, emit=True)
    if code == 0:
        for f in files:
            f.unlink()  # 임시 폴더의 사본이다. 원본(packs/)은 그대로다.
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
