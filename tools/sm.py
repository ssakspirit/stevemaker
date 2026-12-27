#!/usr/bin/env python3
"""stevemaker — 마인크래프트 에듀케이션·베드락 공통 애드온을 만드는 도구.

  sm.py doctor                 설치 상태(Regolith, TypeScript, 게임 폴더)와 작업 폴더 확인
  sm.py setup                  TypeScript 와 타입 정의 받기(없거나 버전이 다를 때만. doctor 가 알려 준다)
  sm.py new <id> [--title 제목] [--ns 이름공간] [--author 이름]
  sm.py check <id>             검증과 타입 검사만(게임 폴더는 건드리지 않음)
  sm.py check --bp <폴더> [--rp <폴더>]   worlds/ 밖의 팩 검증
  sm.py run <id> [프로필]      검증 → 게임 개발 팩 폴더로 내보내기
  sm.py watch <id> [프로필]    파일이 바뀔 때마다 run
  sm.py pack <id>              dist/<id>-<버전>.mcaddon 만들기
  sm.py import <id> --bp <폴더> [--rp <폴더>]   기존 팩을 worlds/ 로 가져오기

월드는 도구 옆이 아니라 작업 폴더의 worlds/ 에 둔다. 작업 폴더는 지금 폴더에서 위로 올라가며 worlds/<id>/config.json 이
있는 곳을 찾고, 없으면 지금 폴더다. 명령 앞에 --workspace <폴더> 로 직접 정할 수 있다.
--data <폴더> 는 node_modules 를 둘 곳이다(플러그인으로 설치했을 때 쓴다. 없으면 도구가 있는 폴더).

프로필: default(설치된 에디션 모두) · edu · bedrock · pack
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import uuid
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "templates" / "world"
sys.path.insert(0, str(ROOT / "tools"))
import tsbuild  # noqa: E402
import validate  # noqa: E402

FILTERS = ("validate.py", "tsbuild.py", "stamp.py")
ID_RE = re.compile(r"^[a-z][a-z0-9_]*$")
EDU_DEFAULT = Path(os.environ.get("APPDATA", "")) / "Minecraft Education Edition/games/com.mojang"
EDU_STORE = Path(os.environ.get("LOCALAPPDATA", "")) / "Packages/Microsoft.MinecraftEducationEdition_8wekyb3d8bbwe/LocalState/games/com.mojang"
BEDROCK_DEFAULT = Path(os.environ.get("APPDATA", "")) / "Minecraft Bedrock/Users/Shared/games/com.mojang"


# 작업 폴더. main() 이 정한다.
WORKSPACE = Path.cwd()
WORLDS = WORKSPACE / "worlds"


def die(msg):
    print(f"중단: {msg}", file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------- 환경

def find_regolith():
    exe = shutil.which("regolith")
    if exe:
        return exe
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")):
        if base and (Path(base) / "regolith" / "regolith.exe").is_file():
            return str(Path(base) / "regolith" / "regolith.exe")
    return None


def edu_path():
    """에듀 com.mojang. 스토어 판과 설치 판의 자리가 다르다."""
    env = os.environ.get("COM_MOJANG_EDU")
    for p in ([Path(env)] if env else []) + [EDU_DEFAULT, EDU_STORE]:
        if p.is_dir():
            return p
    return None


def bedrock_path():
    env = os.environ.get("COM_MOJANG")
    for p in ([Path(env)] if env else []) + [BEDROCK_DEFAULT]:
        if p.is_dir():
            return p
    return None


def find_workspace(start):
    """worlds/<id>/config.json 이 있는 가장 가까운 윗폴더. 없으면 시작한 폴더."""
    start = Path(start).resolve()
    for d in (start, *start.parents):
        if any((d / "worlds").glob("*/config.json")):
            return d
    return start


def refuse_installed_copy():
    """설치된 플러그인 폴더 안에 월드를 만들면 업데이트할 때 잃는다."""
    parts = [p.lower() for p in ROOT.parts]
    installed = ("plugins", "cache") in zip(parts, parts[1:])
    if installed and WORKSPACE.is_relative_to(ROOT):
        die("여기는 설치된 플러그인 폴더라 업데이트하면 사라진다. 월드를 둘 폴더에서 실행하거나 --workspace 로 정한다")


def ensure_shims():
    """월드의 config.json 이 부르는 필터(../../.stevemaker/*.py)를 지금 이 도구로 이어 준다.

    도구의 자리는 PC 마다, 플러그인 버전마다 다르므로 config.json 에 적지 않고 명령을 실행할 때마다 새로 쓴다.
    """
    d = WORKSPACE / ".stevemaker"
    d.mkdir(parents=True, exist_ok=True)
    files = {".gitignore": "*\n"}
    for name in FILTERS:
        target = json.dumps(str(ROOT / "tools" / name))
        files[name] = ("# sm.py 가 만든 파일. 고치지 않는다(실행할 때마다 덮어쓴다).\n"
                       f"import runpy\nrunpy.run_path({target}, run_name=\"__main__\")\n")
    for name, text in files.items():
        f = d / name
        if not f.is_file() or f.read_text(encoding="utf-8") != text:
            f.write_text(text, encoding="utf-8")


def ensure_editor_config(wdir):
    """편집기(VS Code)가 타입 정의를 찾게 한다. 이 저장소 안의 월드는 루트의 tsconfig.json 을 쓴다."""
    if WORKSPACE == ROOT or not tsbuild.ts_files(pack_dirs(wdir)[0]):
        return
    config = {
        "extends": (ROOT / "tsconfig.json").as_posix(),
        "compilerOptions": {"paths": {"@minecraft/*": [(tsbuild.modules_dir() / "@minecraft").as_posix() + "/*"]}},
        "include": ["packs/BP/scripts/**/*.ts", (ROOT / "tools" / "types").as_posix() + "/*.d.ts"],
    }
    (wdir / "tsconfig.json").write_text(json.dumps(config, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def ensure_env(wdir):
    """Regolith 가 에듀 폴더를 찾도록 worlds/<id>/.env 를 맞춘다(PC 마다 다르므로 git 에는 넣지 않는다)."""
    edu = edu_path()
    env_file = wdir / ".env"
    if edu is None or edu == EDU_DEFAULT:
        if env_file.exists():
            env_file.unlink()
        return
    want = f"COM_MOJANG_EDU={edu.as_posix()}\n"
    if not env_file.exists() or env_file.read_text(encoding="utf-8") != want:
        env_file.write_text(want, encoding="utf-8")


def world_dir(wid):
    wdir = WORLDS / wid
    if not (wdir / "config.json").is_file():
        have = sorted(p.name for p in WORLDS.iterdir() if (p / "config.json").is_file()) if WORLDS.is_dir() else []
        die(f"{WORLDS / wid} 가 없다. 있는 월드: {', '.join(have) or '(없음)'}")
    ensure_shims()
    ensure_editor_config(wdir)
    return wdir


def pack_dirs(wdir):
    packs = json.loads((wdir / "config.json").read_text(encoding="utf-8"))["packs"]
    bp = wdir / packs["behaviorPack"]
    rp = wdir / packs["resourcePack"] if packs.get("resourcePack") else None
    return bp, rp


def profiles_of(wdir):
    return json.loads((wdir / "config.json").read_text(encoding="utf-8"))["regolith"]["profiles"]


def regolith(wdir, *args):
    exe = find_regolith()
    if not exe:
        die("Regolith 가 없다. 설치: winget install Bedrock-OSS.regolith")
    ensure_env(wdir)
    return subprocess.run([exe, *args], cwd=wdir).returncode


def pick_profile(wdir, asked):
    profiles = profiles_of(wdir)
    if asked:
        if asked not in profiles:
            die(f"프로필 '{asked}' 이 없다. 있는 프로필: {', '.join(profiles)}")
        return asked
    edu, bedrock = edu_path(), bedrock_path()
    if edu and bedrock:
        return "default"
    if edu and "edu" in profiles:
        print("베드락 폴더가 없어 에듀로만 내보낸다.")
        return "edu"
    if bedrock and "bedrock" in profiles:
        print("에듀 폴더가 없어 베드락으로만 내보낸다.")
        return "bedrock"
    die("이 PC 에서 에듀·베드락의 com.mojang 폴더를 찾지 못했다(sm.py doctor)")


# ---------------------------------------------------------------- 명령

def cmd_setup(_):
    npm = shutil.which("npm")
    if not npm:
        die("Node.js 가 없다. 설치: winget install OpenJS.NodeJS.LTS (설치한 뒤 터미널을 새로 연다)")
    if not tsbuild.setup_problems(tsbuild.modules_dir()):
        print(f"이미 준비됨: {tsbuild.modules_dir()}")
        return
    data = tsbuild.data_dir()
    data.mkdir(parents=True, exist_ok=True)
    if data.resolve() != ROOT:
        for name in ("package.json", "package-lock.json"):
            shutil.copyfile(ROOT / name, data / name)
    code = subprocess.run([npm, "ci", "--no-audit", "--no-fund"], cwd=data).returncode
    problems = tsbuild.setup_problems(tsbuild.modules_dir())
    if code or problems:
        die(f"설치 실패(npm 종료 코드 {code}) {'; '.join(problems)}")
    print(f"준비됨: {tsbuild.modules_dir()}")


def cmd_doctor(_):
    print(f"도구       {ROOT}")
    print(f"작업 폴더  {WORKSPACE}")
    exe = find_regolith()
    print(f"Regolith   {exe or '없음 — winget install Bedrock-OSS.regolith'}")
    if exe:
        out = subprocess.run([exe, "--version"], capture_output=True, text=True).stdout.strip()
        print(f"           {out}")
    print(f"에듀       {edu_path() or '찾지 못함'}")
    print(f"베드락     {bedrock_path() or '찾지 못함'}")
    base = validate.BASELINE["script_modules"]["@minecraft/server"]
    print(f"기준선     @minecraft/server {base['max_verified']} — {base['근거']}")
    node = shutil.which("node")
    ts = tsbuild.installed_version("typescript")
    if not node:
        print("TypeScript Node.js 없음 — .ts 로 쓴 월드를 내보내려면 https://nodejs.org 에서 설치한 뒤 sm.py setup")
    elif not ts:
        print("TypeScript 설치 안 됨 — sm.py setup")
    else:
        print(f"TypeScript {ts}")
        for name, mod in validate.BASELINE["script_modules"].items():
            have = tsbuild.installed_version(name)
            mark = "" if have == mod["max_verified"] else f"  ← 기준선 {mod['max_verified']} 과 다르다(sm.py setup)"
            print(f"           타입 정의 {name} {have or '없음'}{mark}")
    worlds = sorted(p.name for p in WORLDS.iterdir() if (p / "config.json").is_file()) if WORLDS.is_dir() else []
    print(f"월드       {', '.join(worlds) or '(없음)'}")


def fill(text, values):
    for key, val in values.items():
        text = text.replace(key, val)
    return text


def copy_template(dst, values, only_top=False):
    for src in sorted(TEMPLATE.rglob("*")):
        rel = src.relative_to(TEMPLATE)
        if only_top and len(rel.parts) > 1:
            continue
        target = dst / fill(rel.as_posix(), values)
        if src.is_dir():
            if not only_top:
                target.mkdir(parents=True, exist_ok=True)
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            text = src.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            shutil.copyfile(src, target)
            continue
        target.write_bytes(fill(text, values).encode("utf-8"))


def template_values(wid, title, ns, author):
    return {
        "__ID__": wid,
        "__NS__": ns,
        "__TITLE__": title,
        "__AUTHOR__": author,
        "__SERVER_VERSION__": validate.BASELINE["script_modules"]["@minecraft/server"]["max_verified"],
        "__MIN_ENGINE__": json.dumps(validate.BASELINE["min_engine_version"]),
        "__UUID_BP__": str(uuid.uuid4()),
        "__UUID_BP_DATA__": str(uuid.uuid4()),
        "__UUID_BP_SCRIPT__": str(uuid.uuid4()),
        "__UUID_RP__": str(uuid.uuid4()),
        "__UUID_RP_MODULE__": str(uuid.uuid4()),
    }


def cmd_new(a):
    if not ID_RE.match(a.id):
        die("id 는 영문 소문자로 시작하고 소문자·숫자·_ 만 쓴다(폴더·팩 이름이 된다)")
    ns = a.ns or a.id
    if not ID_RE.match(ns):
        die("이름공간도 영문 소문자·숫자·_ 만 쓴다")
    refuse_installed_copy()
    wdir = WORLDS / a.id
    if wdir.exists():
        die(f"{wdir} 가 이미 있다")
    copy_template(wdir, template_values(a.id, a.title or a.id, ns, a.author))
    print(f"만듦: {wdir}  (이름공간 {ns})")
    bp, rp = pack_dirs(world_dir(a.id))
    rep = validate.validate(bp, rp)
    validate.print_report(rep)
    tsbuild.report(bp, emit=False)
    print(f"다음: sm.py run {a.id}")


def cmd_check(a):
    if a.bp:
        bp, rp = Path(a.bp), (Path(a.rp) if a.rp else None)
    elif a.id:
        bp, rp = pack_dirs(world_dir(a.id))
    else:
        die("월드 id 나 --bp <폴더> 를 준다")
    rep = validate.validate(bp, rp)
    validate.print_report(rep)
    types_failed = tsbuild.report(bp, emit=False)
    sys.exit(1 if rep.count("오류") or (a.strict and rep.count("경고")) or types_failed else 0)


def cmd_run(a):
    wdir = world_dir(a.id)
    sys.exit(regolith(wdir, "run", pick_profile(wdir, a.profile)))


def cmd_watch(a):
    wdir = world_dir(a.id)
    sys.exit(regolith(wdir, "watch", pick_profile(wdir, a.profile)))


def cmd_pack(a):
    wdir = world_dir(a.id)
    build = wdir / "build"
    if build.exists():
        shutil.rmtree(build)
    code = regolith(wdir, "run", "pack")
    if code:
        sys.exit(code)
    bp, _ = pack_dirs(wdir)
    header = json.loads((bp / "manifest.json").read_bytes().decode("utf-8-sig"))["header"]
    version = ".".join(str(n) for n in header["version"])
    dist = WORKSPACE / "dist"
    dist.mkdir(exist_ok=True)
    out = dist / f"{a.id}-{version}.mcaddon"
    count = 0
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for pack in sorted(p for p in build.iterdir() if (p / "manifest.json").is_file()):
            for f in sorted(pack.rglob("*")):
                if f.is_file():
                    z.write(f, f.relative_to(build).as_posix())
                    count += 1
    print(f"만듦: {out}  (파일 {count}개)")


def cmd_import(a):
    if not ID_RE.match(a.id):
        die("id 는 영문 소문자로 시작하고 소문자·숫자·_ 만 쓴다")
    refuse_installed_copy()
    src_bp = Path(a.bp)
    src_rp = Path(a.rp) if a.rp else None
    for p in (src_bp, src_rp):
        if p and not (p / "manifest.json").is_file():
            die(f"manifest.json 이 없는 폴더: {p}")
    wdir = WORLDS / a.id
    if wdir.exists():
        die(f"{wdir} 가 이미 있다")
    copy_template(wdir, template_values(a.id, a.id, a.id, a.author), only_top=True)
    shutil.copytree(src_bp, wdir / "packs" / "BP")
    if src_rp:
        shutil.copytree(src_rp, wdir / "packs" / "RP")
    (wdir / "packs" / "data").mkdir(parents=True, exist_ok=True)

    # 게임 안 폴더 이름을 원래대로 두고, RP 가 없으면 설정에서 뺀다. 가져온 스크립트에는 빌드 표시 자리가 없으니 stamp 도 뺀다.
    cfg_path = wdir / "config.json"
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    if not src_rp:
        del cfg["packs"]["resourcePack"]
    reg = cfg["regolith"]
    reg["filterDefinitions"].pop("stamp", None)
    for prof in reg["profiles"].values():
        prof["filters"] = [f for f in prof["filters"] if f.get("filter") != "stamp"]
        exports = prof["export"] if isinstance(prof["export"], list) else [prof["export"]]
        for ex in exports:
            ex["bpName"] = f"'{src_bp.name}'"
            if src_rp:
                ex["rpName"] = f"'{src_rp.name}'"
            else:
                ex.pop("rpName", None)
    cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"가져옴: {wdir}  (원본은 그대로 둠)")
    rep = validate.validate(*pack_dirs(world_dir(a.id)))
    validate.print_report(rep)
    print("주의: 이제부터 원본은 worlds/ 쪽이다. run 하면 게임 폴더의 같은 이름 팩을 덮어쓰려 하고,")
    print("      Regolith 가 만든 폴더가 아니면 안전장치가 멈춘다(그 폴더를 직접 치우거나 이름을 바꾼 뒤 다시).")


def main():
    global WORKSPACE, WORLDS
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workspace", help="worlds/ 가 있는(생길) 폴더")
    ap.add_argument("--data", help="node_modules 를 둘 폴더")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("doctor").set_defaults(fn=cmd_doctor)
    sub.add_parser("setup").set_defaults(fn=cmd_setup)

    p = sub.add_parser("new")
    p.add_argument("id")
    p.add_argument("--title")
    p.add_argument("--ns")
    p.add_argument("--author", default="stevecoding")
    p.set_defaults(fn=cmd_new)

    p = sub.add_parser("check")
    p.add_argument("id", nargs="?")
    p.add_argument("--bp")
    p.add_argument("--rp")
    p.add_argument("--strict", action="store_true", help="경고도 실패로 본다")
    p.set_defaults(fn=cmd_check)

    for name, fn in (("run", cmd_run), ("watch", cmd_watch)):
        p = sub.add_parser(name)
        p.add_argument("id")
        p.add_argument("profile", nargs="?")
        p.set_defaults(fn=fn)

    p = sub.add_parser("pack")
    p.add_argument("id")
    p.set_defaults(fn=cmd_pack)

    p = sub.add_parser("import")
    p.add_argument("id")
    p.add_argument("--bp", required=True)
    p.add_argument("--rp")
    p.add_argument("--author", default="stevecoding")
    p.set_defaults(fn=cmd_import)

    a = ap.parse_args()
    if a.data:
        os.environ["STEVEMAKER_DATA"] = str(Path(a.data).resolve())  # Regolith 가 부르는 필터에도 전해진다
    if a.workspace and not Path(a.workspace).is_dir():
        die(f"작업 폴더가 없다: {a.workspace}")
    WORKSPACE = Path(a.workspace).resolve() if a.workspace else find_workspace(Path.cwd())
    WORLDS = WORKSPACE / "worlds"
    a.fn(a)


if __name__ == "__main__":
    main()
