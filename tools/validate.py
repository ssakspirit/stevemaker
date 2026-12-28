#!/usr/bin/env python3
"""stevemaker 검증기 — 팩을 게임에 넣기 전에 잡을 수 있는 문제를 잡는다.

보통은 sm.py check 가 부른다. 직접:  python validate.py --bp <BP 폴더> [--rp <RP 폴더>] [--strict]

결과는 세 단계다.
  오류  게임에서 깨지거나 프로젝트 방침(stable 전용)을 어김 → 종료 코드 1. sm.py 의 build·sync·pack 이 멈춘다
  경고  동작은 하지만 고치는 게 좋음
  참고  에듀·베드락 차이처럼 알고 있어야 할 것
"""
import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASELINE = json.loads((HERE / "baseline.json").read_text(encoding="utf-8"))

UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
COLOR_NAMES = {"a": "연두", "b": "하늘", "d": "분홍", "e": "노랑", "f": "흰색", "6": "금색", "7": "회색"}


class Report:
    def __init__(self):
        self.items = []  # (단계, 위치, 내용)

    def error(self, where, msg):
        self.items.append(("오류", where, msg))

    def warn(self, where, msg):
        self.items.append(("경고", where, msg))

    def note(self, where, msg):
        self.items.append(("참고", where, msg))

    def count(self, level):
        return sum(1 for it in self.items if it[0] == level)


# ---------------------------------------------------------------- 읽기

def read_text(path, rep, where):
    try:
        return path.read_bytes().decode("utf-8-sig")
    except UnicodeDecodeError:
        rep.error(where, "UTF-8 이 아닌 파일(한글이 깨진다). UTF-8 로 다시 저장할 것")
        return None


def strip_comments(src, quotes='"'):
    """// 와 /* */ 주석을 지운다(문자열 안은 그대로, 줄 수는 유지)."""
    out = []
    i, n = 0, len(src)
    quote = None
    while i < n:
        c = src[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(src[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if c in quotes:
            quote = c
            out.append(c)
            i += 1
            continue
        if c == "/" and i + 1 < n and src[i + 1] == "/":
            while i < n and src[i] != "\n":
                i += 1
            continue
        if c == "/" and i + 1 < n and src[i + 1] == "*":
            j = src.find("*/", i + 2)
            end = n if j < 0 else j + 2
            out.append("\n" * src.count("\n", i, end))
            i = end
            continue
        out.append(c)
        i += 1
    return "".join(out)


def load_json(path, rep, where):
    text = read_text(path, rep, where)
    if text is None:
        return None
    try:
        return json.loads(strip_comments(text))
    except json.JSONDecodeError as e:
        rep.error(where, f"JSON 문법 오류 — {e.lineno}줄 {e.colno}칸: {e.msg}")
        return None


def strings_in(value):
    """값 안의 모든 문자열(rawtext 같은 중첩 구조 포함)."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from strings_in(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings_in(v)


def version_tuple(text):
    try:
        return tuple(int(p) for p in text.split("."))
    except ValueError:
        return None


# ---------------------------------------------------------------- 명령 분석

def split_command(cmd):
    """공백으로 나누되 [] {} 와 따옴표 안은 한 덩어리로 둔다."""
    toks, cur, depth, quoted = [], "", 0, False
    for ch in cmd:
        if quoted:
            cur += ch
            if ch == '"':
                quoted = False
            continue
        if ch == '"':
            quoted = True
            cur += ch
            continue
        if ch in "[{":
            depth += 1
        elif ch in "]}":
            depth = max(0, depth - 1)
        if ch.isspace() and depth == 0:
            if cur:
                toks.append(cur)
                cur = ""
        else:
            cur += ch
    if cur:
        toks.append(cur)
    return toks


EXECUTE_WORDS = {"as", "at", "in", "positioned", "rotated", "facing", "align", "anchored", "if", "unless", "run"}
COORD_RE = re.compile(r"[~^][-+]?\d*\.?\d*|[-+]?\d+\.?\d*")


def skip_coords(toks):
    """좌표 셋을 건너뛴다. '~ ~1 ~' 처럼 띄어 써도, '~~~' 처럼 붙여 써도 된다."""
    got = 0
    while toks and got < 3:
        parts = COORD_RE.findall(toks[0])
        if not parts or "".join(parts) != toks[0]:
            break
        got += len(parts)
        toks = toks[1:]
    return toks


def unwrap_execute(toks):
    """execute ... run <명령> / 옛 문법 execute <대상> <x y z> [detect <x y z> <블록> <값>] <명령> 에서 실제 명령만 남긴다."""
    seen = 0
    while toks and toks[0].lower() == "execute" and seen < 8:
        seen += 1
        if len(toks) < 2:
            return []
        if toks[1].lower() in EXECUTE_WORDS:
            lowered = [t.lower() for t in toks]
            if "run" not in lowered:
                return []  # 조건만 검사하는 execute
            toks = toks[lowered.index("run") + 1:]
        else:
            toks = skip_coords(toks[2:])
            if toks and toks[0].lower() == "detect":
                toks = skip_coords(toks[1:])[2:]
    return toks


class Refs:
    """명령에서 뽑은 참조들. (위치, 이름)"""

    def __init__(self):
        self.functions = []
        self.scenes = []
        self.structures = []
        self.commands = {}  # 명령 이름 → [위치]
        self.area_schedules = []  # schedule on_area_loaded 를 쓴 위치


def analyze_command(cmd, where, refs):
    cmd = cmd.strip()
    if cmd.startswith("/"):
        cmd = cmd[1:]
    toks = unwrap_execute(split_command(cmd))
    if not toks:
        return
    name = toks[0].lower()
    refs.commands.setdefault(name, []).append(where)
    arg = [t.strip('"') for t in toks[1:]]
    if name == "function" and arg:
        refs.functions.append((where, arg[0]))
    elif name == "dialogue" and arg:
        sub = arg[0].lower()
        if sub == "open" and len(arg) >= 4:      # dialogue open <npc> <player> [scene]
            refs.scenes.append((where, arg[3]))
        elif sub == "change" and len(arg) >= 3:  # dialogue change <npc> <scene> [players]
            refs.scenes.append((where, arg[2]))
    elif name == "structure" and len(arg) >= 2 and arg[0].lower() == "load":
        refs.structures.append((where, arg[1]))
    elif name == "schedule" and len(arg) >= 3:
        if arg[0].lower() == "delay" and arg[1].lower() == "add":
            refs.functions.append((where, arg[2]))
        elif arg[0].lower() == "on_area_loaded" and arg[1].lower() == "add":
            refs.functions.append((where, arg[-1]))
            refs.area_schedules.append(where)


# ---------------------------------------------------------------- 검사

def script_exists(target):
    """스크립트 파일이 있는가. 확장자를 빼고 써도 게임이 .js 를 찾아 주고(에듀 1.26.34 실측, docs/facts.md),
    .ts 원본은 build 때 같은 이름의 .js 가 된다(tools/tsbuild.py)."""
    if target.is_file():
        return True
    if target.with_name(target.name + ".js").is_file() or target.with_name(target.name + ".ts").is_file():
        return True
    return target.suffix == ".js" and target.with_suffix(".ts").is_file()


def check_manifest(root, kind, rep):
    where = f"{kind}/manifest.json"
    path = root / "manifest.json"
    if not path.is_file():
        rep.error(where, "manifest.json 이 없다")
        return None
    man = load_json(path, rep, where)
    if not isinstance(man, dict):
        return None
    header = man.get("header") or {}
    uuids = []
    hid = header.get("uuid")
    if not isinstance(hid, str) or not UUID_RE.match(hid):
        rep.error(where, f"header.uuid 가 UUID 형식이 아니다: {hid!r}")
    else:
        uuids.append(hid.lower())
    if "min_engine_version" not in header:
        rep.warn(where, "header.min_engine_version 이 없다(명령 문법 버전이 옛것으로 잡힌다)")
    modules = man.get("modules") or []
    if not modules:
        rep.error(where, "modules 가 비어 있다")
    for m in modules:
        mid = m.get("uuid")
        if not isinstance(mid, str) or not UUID_RE.match(mid):
            rep.error(where, f"modules[{m.get('type')}].uuid 가 UUID 형식이 아니다: {mid!r}")
        else:
            uuids.append(mid.lower())
    if len(set(uuids)) != len(uuids):
        rep.error(where, "같은 UUID 를 두 번 썼다(header 와 modules 는 서로 달라야 한다)")

    if kind != "BP":
        return man

    deps = man.get("dependencies") or []
    declared = {}
    for d in deps:
        name = d.get("module_name")
        if not name:
            continue
        ver = str(d.get("version", ""))
        declared[name] = ver
        if "-" in ver:
            rep.error(where, f"{name} {ver}: 베타·프리뷰 버전은 쓰지 않는다(stable 전용 방침, 에듀는 베타 채널이 막혀 있다)")
            continue
        base = BASELINE["script_modules"].get(name)
        if base is None:
            rep.warn(where, f"{name} {ver}: 에듀에서 실측한 기록이 없는 모듈(tools/baseline.json). 실측 후 기록할 것")
            continue
        got, limit = version_tuple(ver), version_tuple(base["max_verified"])
        if got is None:
            rep.error(where, f"{name} 버전 형식이 이상하다: {ver!r}")
        elif got > limit:
            rep.warn(where, f"{name} {ver}: 에듀 실측 기준({base['max_verified']})보다 높다. 에듀에서 불러와지는지 실측할 것")

    for m in modules:
        if m.get("type") != "script":
            continue
        entry = m.get("entry")
        if not entry:
            rep.error(where, "script 모듈에 entry 가 없다")
        elif not script_exists(root / entry):
            rep.error(where, f"script 모듈의 entry 파일이 없다: {entry}")
        if "@minecraft/server" not in declared:
            rep.error(where, "script 모듈이 있는데 dependencies 에 @minecraft/server 가 없다")
    man["_declared"] = declared
    return man


def check_json_files(root, kind, rep):
    """모든 .json 이 읽히는지. 읽힌 것은 {상대경로: 값} 으로 돌려준다."""
    loaded = {}
    for path in sorted(root.rglob("*.json")):
        rel = path.relative_to(root).as_posix()
        if rel == "manifest.json" or any(p.startswith(".") or p == "node_modules" for p in rel.split("/")):
            continue
        obj = load_json(path, rep, f"{kind}/{rel}")
        if obj is not None:
            loaded[rel] = obj
    return loaded


def check_functions(bp, jsons, refs, rep):
    fdir = bp / "functions"
    functions = set()
    if not fdir.is_dir():
        return functions
    for path in sorted(fdir.rglob("*.mcfunction")):
        fid = path.relative_to(fdir).with_suffix("").as_posix()
        functions.add(fid.lower())
        where = f"BP/functions/{fid}.mcfunction"
        text = read_text(path, rep, where)
        if text is None:
            continue
        slashes = 0
        for no, line in enumerate(text.splitlines(), 1):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("/"):
                slashes += 1
            analyze_command(line, f"{where}:{no}", refs)
        if slashes:
            rep.warn(where, f"/ 로 시작하는 줄 {slashes}개 — mcfunction 에서는 / 없이 쓴다")
    tick = jsons.get("functions/tick.json")
    if isinstance(tick, dict):
        for name in tick.get("values") or []:
            refs.functions.append(("BP/functions/tick.json", str(name)))
    return functions


def check_dialogue(bp, jsons, refs, rep):
    scenes = {}
    banned = set(BASELINE["dialogue_banned_colors"])
    max_buttons = BASELINE["dialogue_max_buttons"]
    for rel, obj in jsons.items():
        if not rel.startswith("dialogue/"):
            continue
        where = f"BP/{rel}"
        body = obj.get("minecraft:npc_dialogue") if isinstance(obj, dict) else None
        if not isinstance(body, dict):
            rep.error(where, "minecraft:npc_dialogue 가 없다")
            continue
        colors, emoji = {}, set()
        for scene in body.get("scenes") or []:
            tag = scene.get("scene_tag")
            if not tag:
                rep.error(where, "scene_tag 가 없는 장면이 있다")
                continue
            if tag in scenes:
                rep.error(where, f"scene_tag 중복: {tag} ({scenes[tag]} 에도 있다)")
            scenes[tag] = where
            buttons = scene.get("buttons") or []
            if len(buttons) > max_buttons:
                rep.warn(where, f"{tag}: 버튼 {len(buttons)}개 — 대화창 버튼은 {max_buttons}개까지")
            shown = [scene.get("npc_name"), scene.get("text")] + [b.get("name") for b in buttons]
            for text in strings_in(shown):
                for code in re.findall(r"§(.)", text):
                    if code in banned:
                        colors.setdefault(code, set()).add(tag)
                if any(ord(ch) > 0xFFFF or ch == "\ufe0f" for ch in text):
                    emoji.add(tag)
            commands = list(scene.get("on_open_commands") or []) + list(scene.get("on_close_commands") or [])
            for b in buttons:
                commands += list(b.get("commands") or [])
            for cmd in commands:
                if isinstance(cmd, str):
                    analyze_command(cmd, f"{where} [{tag}]", refs)
        for code in sorted(colors):
            tags = sorted(colors[code])
            more = f" 외 {len(tags) - 3}곳" if len(tags) > 3 else ""
            rep.warn(where, f"§{code}({COLOR_NAMES.get(code, '')}) — 밝은 대화창에서 안 보이는 색: {', '.join(tags[:3])}{more}")
        if emoji:
            rep.warn(where, f"이모지는 게임에서 안 나온다: {', '.join(sorted(emoji)[:3])}")
    return scenes


def check_scripts(bp, manifest, rep):
    sdir = bp / "scripts"
    if not sdir.is_dir():
        return
    declared = (manifest or {}).get("_declared", {})
    server_major = (version_tuple(declared.get("@minecraft/server", "")) or (0,))[0]
    import_re = re.compile(r"""(?:\bimport|\bexport)\s+(?:[^'"`;]*?\bfrom\s+)?["']([^"']+)["']""")
    sources = [p for p in sdir.rglob("*") if p.suffix in (".js", ".ts") and not p.name.endswith(".d.ts")
               and not (p.suffix == ".js" and p.with_suffix(".ts").is_file())]  # .ts 에서 만든 .js 는 원본만 본다
    for path in sorted(sources):
        where = f"BP/{path.relative_to(bp).as_posix()}"
        text = read_text(path, rep, where)
        if text is None:
            continue
        code = strip_comments(text, quotes="\"'`")
        for spec in import_re.findall(code):
            if spec.startswith("@minecraft/"):
                if spec not in declared:
                    rep.error(where, f"{spec} 를 불러오는데 manifest.json dependencies 에 없다")
            elif spec.startswith("."):
                if not script_exists(path.parent / spec):
                    rep.error(where, f"불러오는 파일이 없다: {spec}")
        for rule in BASELINE["beta_only_api"]:
            if rule["pattern"] in code:
                rep.error(where, f"{rule['pattern']} — 베타 전용 API. {rule['이유']}")
        for rule in BASELINE.get("edu_broken_api", []):
            if rule["pattern"] in code:
                rep.error(where, f"{rule['pattern']} — 에듀에서 동작하지 않는다. {rule['이유']}")
        if server_major >= 2:
            for rule in BASELINE.get("removed_in_v2", []):
                if rule["pattern"] in code:
                    rep.error(where, f"{rule['pattern']} — @minecraft/server 2.x 에 없다. {rule['이유']}")


def check_refs(bp, functions, scenes, refs, rep):
    for where, name in refs.functions:
        if name.lower() not in functions:
            rep.error(where, f"없는 함수를 부른다: {name}")
    for where, name in refs.scenes:
        if name not in scenes:
            rep.error(where, f"없는 대화 장면을 연다: {name}")
    for where, name in refs.structures:
        if ":" not in name:
            continue  # 이름공간이 없으면 월드에 저장한 구조물(mystructure)
        ns, short = name.split(":", 1)
        if ns == "mystructure":
            continue
        if not (bp / "structures" / ns / f"{short}.mcstructure").is_file():
            rep.warn(where, f"팩에 없는 구조물: {name} (structures/{ns}/{short}.mcstructure)")
    if refs.area_schedules:
        rep.note(refs.area_schedules[0], "schedule on_area_loaded 가 든 함수는 에듀에서 불러와지지 않은 적이 있다 — "
                 f"/function 으로 불러 보아 확인한다. {len(refs.area_schedules)}곳에서 씀")
    known = set(BASELINE["bedrock_commands"])
    for name in sorted(refs.commands):
        if name not in known and name.isalpha():
            places = refs.commands[name]
            rep.note(places[0], f"'{name}' 명령은 베드락 공식 명령 목록(stable)에 없다 — 에듀 전용이거나 오타. {len(places)}곳에서 씀")


def check_blocks(bp_jsons, rp, rp_jsons, rep):
    """커스텀 블록이 RP blocks.json 에 있는지, 텍스처 파일이 있는지."""
    if rp is None:
        return
    blocks_json = rp_jsons.get("blocks.json")
    for rel, obj in bp_jsons.items():
        if not rel.startswith("blocks/") or not isinstance(obj, dict):
            continue
        ident = ((obj.get("minecraft:block") or {}).get("description") or {}).get("identifier")
        if ident and isinstance(blocks_json, dict) and ident not in blocks_json:
            rep.warn(f"BP/{rel}", f"{ident} 이 RP/blocks.json 에 없다(텍스처가 안 입혀진다)")
    for name in ("textures/terrain_texture.json", "textures/item_texture.json"):
        data = (rp_jsons.get(name) or {}).get("texture_data") if isinstance(rp_jsons.get(name), dict) else None
        if not isinstance(data, dict):
            continue
        for key, entry in data.items():
            tex = entry.get("textures") if isinstance(entry, dict) else None
            for p in strings_in(tex):
                if not p.startswith("textures/"):
                    continue
                if not any((rp / (p + ext)).is_file() for ext in (".png", ".tga", ".jpg", ".jpeg", "")):
                    rep.warn(f"RP/{name}", f"{key}: 텍스처 파일이 없다 — {p} (바닐라 텍스처를 가리키는 것이면 무시)")


def check_pair(bp_man, rp_man, rep):
    if not (bp_man and rp_man):
        return
    rp_id = str((rp_man.get("header") or {}).get("uuid", "")).lower()
    bp_id = str((bp_man.get("header") or {}).get("uuid", "")).lower()
    if rp_id and rp_id == bp_id:
        rep.error("RP/manifest.json", "BP 와 RP 의 header.uuid 가 같다")
    linked = [str(d.get("uuid", "")).lower() for d in bp_man.get("dependencies") or [] if d.get("uuid")]
    if rp_id and rp_id not in linked:
        rep.warn("BP/manifest.json", "dependencies 에 RP 의 uuid 가 없다 — 월드에 BP 만 넣으면 RP 가 따라오지 않는다")


def validate(bp, rp=None):
    rep = Report()
    bp = Path(bp)
    rp = Path(rp) if rp else None
    if not bp.is_dir():
        rep.error("BP", f"폴더가 없다: {bp}")
        return rep
    if rp is not None and not (rp / "manifest.json").is_file():
        rp = None  # RP 없는 팩
    bp_man = check_manifest(bp, "BP", rep)
    bp_jsons = check_json_files(bp, "BP", rep)
    rp_man = check_manifest(rp, "RP", rep) if rp else None
    rp_jsons = check_json_files(rp, "RP", rep) if rp else {}
    refs = Refs()
    functions = check_functions(bp, bp_jsons, refs, rep)
    scenes = check_dialogue(bp, bp_jsons, refs, rep)
    check_scripts(bp, bp_man, rep)
    check_refs(bp, functions, scenes, refs, rep)
    check_blocks(bp_jsons, rp, rp_jsons, rep)
    check_pair(bp_man, rp_man, rep)
    return rep


def print_report(rep, out=None):
    out = out or sys.stdout
    for level in ("오류", "경고", "참고"):
        for lv, where, msg in rep.items:
            if lv == level:
                print(f"{lv}  {where}\n      {msg}", file=out)
    print(f"검증 결과: 오류 {rep.count('오류')} · 경고 {rep.count('경고')} · 참고 {rep.count('참고')}", file=out)


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument("--bp", required=True)
    ap.add_argument("--rp")
    ap.add_argument("--strict", action="store_true")
    a = ap.parse_args(argv)
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
    rep = validate(a.bp, a.rp)
    print_report(rep)
    return 1 if rep.count("오류") or (a.strict and rep.count("경고")) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
