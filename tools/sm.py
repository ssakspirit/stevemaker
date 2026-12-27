#!/usr/bin/env python3
"""stevemaker — 마인크래프트 에듀케이션·베드락 공통 애드온을 만드는 도구.

작업 중인 월드 폴더에서 실행한다. 팩의 원본은 게임의 development_behavior_packs·development_resource_packs 에 있다.

  sm.py world                  이 월드의 이름, 적용된 팩과 그 위치(월드 폴더가 아니면 월드 목록)
  sm.py new <id> [--title 제목] [--ns 이름공간]   개발 팩 폴더에 새 팩 만들기
  sm.py check [팩]             검증과 타입 검사만. 아무것도 고치지 않는다
  sm.py build [팩]             검사하고 .ts 에서 게임이 읽는 .js 만들기
  sm.py apply <팩>             이 월드에 팩 적용(월드를 닫은 상태에서)
  sm.py backup [팩]            팩을 백업 폴더에 zip 으로 보관
  sm.py sync <팩>              다른 에디션의 개발 팩 폴더로 복사(에듀 → 베드락)
  sm.py pack <팩>              나눠 줄 .mcaddon
  sm.py mcworld                팩까지 넣은 .mcworld(월드를 닫은 상태에서)
  sm.py doctor                 설치 상태 확인
  sm.py setup                  TypeScript 와 타입 정의 받기(없거나 버전이 다를 때만)

[팩] 은 폴더 이름('바다 BP'), 앞부분('바다'), 폴더 경로 가운데 하나. 빼면 이 월드에 적용된 개발 팩 모두.
월드는 지금 폴더에서 위로 올라가며 level.dat 로 찾는다. 명령 앞에 --world <이름이나 폴더> 로 정할 수도 있다.
백업과 배포 파일은 사용자 폴더의 stevemaker/ 에 둔다(환경 변수 STEVEMAKER_HOME 으로 바꿀 수 있다).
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
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "templates" / "pack"
STORY = ROOT / "templates" / "story"   # 대화·목표·길 안내·컷신 견본. TEMPLATE 위에 겹쳐 쓴다
BINARY = {".png", ".ogg"}              # 견본에서 글자를 채우지 않고 그대로 복사하는 파일
sys.path.insert(0, str(ROOT / "tools"))
import game  # noqa: E402
import tsbuild  # noqa: E402
import validate  # noqa: E402

ID_RE = re.compile(r"^[a-z][a-z0-9_]*$")
HOME = Path(os.environ.get("STEVEMAKER_HOME") or Path.home() / "stevemaker")
# .mcworld 에 넣는 것. 월드 폴더에는 작업 메모나 .git 도 있을 수 있어 게임이 쓰는 것만 고른다.
WORLD_ENTRIES = {
    "db", "level.dat", "level.dat_old", "levelname.txt", "world_icon.jpeg", "education.json", "texts", "structures",
    "world_behavior_packs.json", "world_resource_packs.json", "world_behavior_pack_history.json",
    "world_resource_pack_history.json", "photos", "photo_items", "photomanifest",
}


def die(msg):
    print(f"중단: {msg}", file=sys.stderr)
    sys.exit(1)


def now():
    return f"{datetime.now():%Y%m%d-%H%M%S}"


def safe_name(text):
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", text).strip(" .") or "world"


# ---------------------------------------------------------------- 고르기

def pick_world(a, needed=True):
    if a.world:
        path = Path(a.world)
        if (path / "level.dat").is_file():
            return game.World(path)
        hits = [w for w in game.worlds() if a.world in (w.name, w.dir.name)]
        if len(hits) > 1:
            die(f"이름이 '{a.world}' 인 월드가 {len(hits)}개다. 폴더로 정한다:\n" + "\n".join(f"  {w.dir}" for w in hits))
        if not hits:
            die(f"월드를 찾지 못했다: {a.world}")
        return hits[0]
    world = game.world_here(Path.cwd())
    if needed and not world:
        die("여기는 월드 폴더가 아니다(level.dat 없음). 월드 폴더에서 실행하거나 --world 로 정한다")
    return world


def find_pack(name, world):
    path = Path(name)
    if (path / "manifest.json").is_file():
        path = path.resolve()
        known = next((p for p in game.all_packs("BP", world) if p.dir.resolve() == path), None)
        return known or game.Pack(path, "BP", "따로 둔 팩")
    packs = game.all_packs("BP", world)
    want = name.strip().lower()
    hits = [p for p in packs if p.dir.name.lower() == want] or \
           [p for p in packs if want in (game.short_name(p.dir.name), game.short_name(p.name))]
    if not hits:
        die(f"팩을 찾지 못했다: {name}\n있는 개발 팩: {', '.join(p.dir.name for p in game.dev_packs('BP')) or '(없음)'}")
    first = hits[0]
    rivals = [p for p in hits if p.uuid != first.uuid and p.place == first.place and p.edition is first.edition]
    if rivals:
        die(f"'{name}' 에 맞는 팩이 여럿이다: {', '.join(p.dir.name for p in [first, *rivals])}. 폴더 이름을 그대로 쓴다")
    return first


def applied_dev_packs(world):
    applied = {uid for uid, _ in world.applied("BP")}
    return [p for p in game.dev_packs("BP", world.edition.key if world.edition else None) if p.uuid in applied]


def pick_packs(a):
    world = pick_world(a, needed=False)
    if a.pack:
        return [find_pack(a.pack, world)]
    if not world:
        die("팩 이름을 주거나 월드 폴더에서 실행한다")
    packs = applied_dev_packs(world)
    if not packs:
        die(f"'{world.name}' 월드에 적용된 개발 팩이 없다. sm.py world 로 확인한다")
    return packs


# ---------------------------------------------------------------- 검사와 만들기

def examine(bp, emit, allow_errors=False):
    """검증하고 타입을 검사한다. emit 이면 .js 도 만든다. 문제가 없으면 True."""
    rp = game.partner_rp(bp)
    print(f"■ {bp.dir.name}  ({bp.where}{', 짝 ' + rp.dir.name if rp else ', RP 없음'})")
    rep = validate.validate(bp.dir, rp.dir if rp else None)
    validate.print_report(rep)
    if rep.count("오류") and not allow_errors:
        if emit:
            print("오류가 있어 .js 를 만들지 않았다.")
        else:
            tsbuild.report(bp.dir, emit=False)
        return False
    return not tsbuild.report(bp.dir, emit)


def must_build(bp, allow_errors):
    if not examine(bp, emit=True, allow_errors=allow_errors):
        die("먼저 오류를 고친다" + ("" if allow_errors else "(검증 오류를 알고도 진행하려면 --allow-errors. 타입 오류는 넘길 수 없다)"))


def cmd_check(a):
    results = [examine(p, emit=False) for p in pick_packs(a)]
    sys.exit(0 if all(results) else 1)


def cmd_build(a):
    results = [examine(p, emit=True) for p in pick_packs(a)]
    sys.exit(0 if all(results) else 1)


# ---------------------------------------------------------------- 월드

def cmd_world(a):
    world = pick_world(a, needed=False)
    if not world:
        print("여기는 월드 폴더가 아니다. 최근에 쓴 월드:")
        for w in game.worlds()[:15]:
            print(f"  {w.name}  [{w.edition.title if w.edition else '?'}]\n      {w.dir}")
        return
    print(f"월드    {world.name}\n폴더    {world.dir}\n에디션  {world.edition.title if world.edition else '알 수 없음(게임 폴더 밖)'}")
    if game.world_locked(world):
        print("상태    게임에서 열려 있음")
    for kind, title in (("BP", "행동 팩"), ("RP", "리소스 팩")):
        applied = world.applied(kind)
        print(f"\n적용된 {title} {len(applied)}개")
        for uid, version in applied:
            copies = world.copies(kind, uid)
            if not copies:
                print(f"  ? {uid}  적용 {game.version_text(version)} — 이 PC 에서 파일을 찾지 못함")
                continue
            print(f"  {copies[0].dir.name}  적용 {game.version_text(version)}")
            for p in copies:
                print(f"      {p.place} v{game.version_text(p.version)}  {p.dir}")
            if len({game.digest(p.dir) for p in copies}) > 1:
                print(f"      주의: 같은 팩이 {len(copies)}벌이고 내용이 서로 다르다. 고친 것이 게임에 안 보이면 이것부터 의심한다")
        inside = game.packs_in(world.dir / game.KINDS[kind], kind, "월드 안")
        for p in inside:
            if p.uuid not in {uid for uid, _ in applied}:
                print(f"  (적용 안 됨) {p.dir.name}  월드 안 v{game.version_text(p.version)}")


def require_closed(world, confirmed):
    if game.world_locked(world):
        die(f"게임이 '{world.name}' 월드를 열고 있다. 월드에서 나온 뒤 다시 한다")
    measured = world.edition and world.edition.key == "edu"  # 에듀는 파일 잠금으로 알 수 있다(game.world_locked)
    if not measured and game.game_running() and not confirmed:
        die(f"마인크래프트가 켜져 있다. '{world.name}' 월드가 열려 있지 않은지 사용자에게 확인하고 --closed 를 붙여 다시 한다")


def cmd_apply(a):
    world = pick_world(a)
    bp = find_pack(a.pack, world)
    if bp.edition and world.edition and bp.edition.key != world.edition.key:
        source = bp
        bp = next((p for p in game.dev_packs("BP", world.edition.key) if p.uuid == source.uuid), None)
        if not bp or game.digest(bp.dir) != game.digest(source.dir):
            die(f"원본은 {source.edition.title} 쪽에 있고 이 월드는 {world.edition.title} 월드다. 먼저 sm.py sync {a.pack} 로 최신본을 복사한다")
    if tsbuild.ts_files(bp.dir) and tsbuild.stale(bp.dir)[0]:
        die(f"아직 .js 로 만들지 않은 스크립트가 있다. 먼저 sm.py build {a.pack}")
    require_closed(world, a.closed)
    keep = HOME / "backups" / "_월드 설정" / f"{safe_name(world.name)} {now()}"
    rp = game.partner_rp(bp)
    for pack in [bp] + ([rp] if rp else []):
        path = world.dir / game.WORLD_LISTS[pack.kind]
        entries = []
        if path.is_file():
            entries = game.read_json(path)
            if not isinstance(entries, list):
                die(f"{path.name} 을 읽지 못했다. 고치지 않았다")
            keep.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, keep / path.name)
        mine = next((e for e in entries if str(e.get("pack_id", "")).lower() == pack.uuid), None)
        if mine:
            mine["version"] = pack.version
        else:
            entries.append({"pack_id": pack.uuid, "version": pack.version})
        path.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"적용: {pack.dir.name} v{game.version_text(pack.version)} → {world.name}")
        if len({game.digest(p.dir) for p in world.copies(pack.kind, pack.uuid)}) > 1:
            print("주의: 내용이 다른 같은 팩이 또 있다. sm.py world 로 확인한다")
    if keep.is_dir():
        print(f"이전 적용 목록: {keep}")


# ---------------------------------------------------------------- 새 팩

def fill(text, values):
    for key, val in values.items():
        text = text.replace(key, val)
    return text


def cmd_new(a):
    ns = a.ns or a.id
    for what, value in (("id", a.id), ("이름공간", ns)):
        if not ID_RE.match(value):
            die(f"{what} 는 영문 소문자로 시작하고 소문자·숫자·_ 만 쓴다: {value}")
    eds = game.editions()
    if not eds:
        die("이 PC 에서 에듀·베드락 폴더를 찾지 못했다(sm.py doctor)")
    home = next((e for e in eds if e.key == a.edition), None) if a.edition else eds[0]
    if not home:
        die(f"이 PC 에 {a.edition} 이 없다")
    targets = {"BP": home.dev("BP") / f"{a.id} BP", "RP": home.dev("RP") / f"{a.id} RP"}
    for ed in eds:
        for kind in targets:
            if (ed.dev(kind) / f"{a.id} {kind}").exists():
                die(f"같은 이름의 팩이 이미 있다: {ed.dev(kind) / f'{a.id} {kind}'}")
    values = {
        "__ID__": a.id, "__NS__": ns, "__TITLE__": a.title or a.id, "__AUTHOR__": a.author,
        "__SERVER_VERSION__": validate.BASELINE["script_modules"]["@minecraft/server"]["max_verified"],
        "__MIN_ENGINE__": json.dumps(validate.BASELINE["min_engine_version"]),
        **{f"__UUID_{k}__": str(uuid.uuid4()) for k in ("BP", "BP_DATA", "BP_SCRIPT", "RP", "RP_MODULE")},
    }
    for kind, target in targets.items():
        for layer in [TEMPLATE] + ([STORY] if a.story else []):
            for src in (p for p in sorted((layer / kind).rglob("*")) if p.is_file()):
                dst = target / fill(src.relative_to(layer / kind).as_posix(), values)
                dst.parent.mkdir(parents=True, exist_ok=True)
                data = src.read_bytes()
                if src.suffix not in BINARY:
                    data = fill(data.decode("utf-8").replace("\r\n", "\n"), values).encode("utf-8")
                dst.write_bytes(data)
        print(f"만듦: {target}")
    if a.story:  # 교사 메뉴가 창을 띄운다
        manifest = targets["BP"] / "manifest.json"
        data = json.loads(manifest.read_text(encoding="utf-8"))
        ui = "@minecraft/server-ui"
        data["dependencies"].append({"module_name": ui, "version": validate.BASELINE["script_modules"][ui]["max_verified"]})
        manifest.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    ok = examine(find_pack(str(targets["BP"]), None), emit=True)
    print(f"다음: {'sm.py apply ' + a.id if ok else 'sm.py setup 뒤 sm.py build ' + a.id}")
    sys.exit(0 if ok else 1)


# ---------------------------------------------------------------- 보관과 배포

def read_state():
    data = game.read_json(HOME / "state.json")
    return data if isinstance(data, dict) else {}


def write_state(state):
    HOME.mkdir(parents=True, exist_ok=True)
    (HOME / "state.json").write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def source_files(root):
    """백업용: 원본과 메모까지 모두. 다시 받을 수 있는 것과 .git 만 뺀다."""
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root)
        if path.is_file() and not {".git", "node_modules"} & set(rel.parts):
            yield path, rel


def backup(bp):
    rp = game.partner_rp(bp)
    packs = [bp] + ([rp] if rp else [])
    mark = "".join(game.digest(p.dir, source_files(p.dir)) for p in packs)
    state = read_state()
    last = state.setdefault("backups", {}).get(str(bp.dir))
    if last and last["digest"] == mark and Path(last["file"]).is_file():
        print(f"바뀐 것이 없다. 마지막 백업: {last['file']}")
        return
    out = HOME / "backups" / safe_name(bp.dir.name) / f"{now()}.zip"
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for p in packs:
            for path, rel in source_files(p.dir):
                z.write(path, f"{p.dir.parent.name}/{p.dir.name}/{rel.as_posix()}")
    state["backups"][str(bp.dir)] = {"digest": mark, "file": str(out)}
    write_state(state)
    print(f"백업: {out}")


def cmd_backup(a):
    for bp in pick_packs(a):
        backup(bp)


def cmd_sync(a):
    bp = find_pack(a.pack, pick_world(a, needed=False))
    if bp.place != "개발 팩":
        die(f"개발 팩 폴더에 있는 팩만 복사한다. 이 팩은 {bp.where} 에 있다: {bp.dir}")
    other = next((e for e in game.editions() if e.key != bp.edition.key), None)
    if not other:
        die("이 PC 에 다른 에디션이 없다")
    must_build(bp, a.allow_errors)
    rp = game.partner_rp(bp)
    jobs = [(p, other.dev(p.kind) / p.dir.name) for p in [bp] + ([rp] if rp else [])]
    state = read_state()
    synced = state.setdefault("synced", {})
    # 먼저 모두 살핀 뒤에 복사한다. 우리가 넣은 그대로가 아니면 그쪽에서 고친 것일 수 있다.
    for pack, target in jobs:
        if target.exists() and any(target.iterdir()):
            have = game.digest(target)
            if have not in (synced.get(str(target)), game.digest(pack.dir)) and not a.force:
                die(f"{other.title} 쪽 팩이 마지막으로 복사한 것과 다르다: {target}\n"
                    "그쪽에서 고쳤거나 다른 방법으로 넣은 팩이다. 덮어써도 되는지 사용자에게 확인하고 --force 를 붙인다(백업한 뒤 덮어쓴다)")
    if a.force and jobs[0][1].is_dir():
        backup(game.Pack(jobs[0][1], "BP", "개발 팩", other))
        state = read_state()
        synced = state.setdefault("synced", {})
    for pack, target in jobs:
        files = list(game.shipped_files(pack.dir))
        keep = {rel.as_posix() for _, rel in files}
        if target.is_dir():
            for path, rel in list(game.shipped_files(target)):
                if rel.as_posix() not in keep:
                    path.unlink()
        for path, rel in files:
            (target / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target / rel)
        synced[str(target)] = game.digest(target)
        print(f"복사: {target}  (파일 {len(files)}개)")
    write_state(state)


def cmd_pack(a):
    bp = find_pack(a.pack, pick_world(a, needed=False))
    must_build(bp, a.allow_errors)
    rp = game.partner_rp(bp)
    out = Path(a.out or HOME / "dist") / f"{game.short_name(bp.dir.name)}-{game.version_text(bp.version)}.mcaddon"
    out.parent.mkdir(parents=True, exist_ok=True)
    count = 0
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for p in [bp] + ([rp] if rp else []):
            for path, rel in game.shipped_files(p.dir):
                z.write(path, f"{p.dir.name}/{rel.as_posix()}")
                count += 1
    print(f"만듦: {out}  (파일 {count}개)")


def cmd_mcworld(a):
    world = pick_world(a)
    require_closed(world, a.closed)
    for bp in applied_dev_packs(world):
        must_build(bp, a.allow_errors)
    out = Path(a.out or HOME / "dist") / f"{safe_name(world.name)} {now()}.mcworld"
    out.parent.mkdir(parents=True, exist_ok=True)
    skipped = sorted(p.name for p in world.dir.iterdir() if p.name not in WORLD_ENTRIES | set(game.KINDS.values()))
    lists = {}
    embedded = {}  # (종류, 폴더 이름) → 팩
    for kind in game.KINDS:
        applied = world.applied(kind)
        inside = {p.uuid: p for p in game.packs_in(world.dir / game.KINDS[kind], kind, "월드 안")}
        for uid, version in applied:
            copies = world.copies(kind, uid)
            if copies:
                inside[uid] = copies[0]  # 개발 팩이 있으면 그것이 최신이다
                if version != copies[0].version:
                    print(f"{copies[0].dir.name}: 적용 버전 {game.version_text(version)} → {game.version_text(copies[0].version)}")
                version = copies[0].version
            else:
                print(f"주의: 적용된 팩을 이 PC 에서 찾지 못해 넣지 못했다: {uid}")
            lists.setdefault(kind, []).append({"pack_id": uid, "version": version})
        for p in inside.values():
            name = p.dir.name
            while (kind, name.lower()) in embedded:
                name += "_"
            embedded[(kind, name.lower())] = (name, p)
    try:
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            replaced = {game.WORLD_LISTS[k] for k in lists}
            for entry in sorted(WORLD_ENTRIES - replaced):
                src = world.dir / entry
                for path in ([src] if src.is_file() else sorted(p for p in src.rglob("*") if p.is_file())):
                    z.write(path, path.relative_to(world.dir).as_posix())
            for kind, entries in lists.items():
                z.writestr(game.WORLD_LISTS[kind], json.dumps(entries, ensure_ascii=False, indent=2))
            for (kind, _), (name, p) in embedded.items():
                for path, rel in game.shipped_files(p.dir):
                    z.write(path, f"{game.KINDS[kind]}/{name}/{rel.as_posix()}")
                print(f"넣음: {name} v{game.version_text(p.version)}  ({p.where})")
    except OSError as e:
        out.unlink(missing_ok=True)
        die(f"월드 파일을 읽지 못했다(게임이 열고 있을 수 있다): {e}")
    if skipped:
        print(f"뺀 것(게임이 쓰지 않는 파일): {', '.join(skipped)}")
    photos = world.dir / "photos"
    if photos.is_dir() and any(p.is_file() for p in photos.rglob("*")):
        print("주의: 월드에 찍은 사진(photos)이 들어 있다. 공개로 나눠 줄 것이면 확인한다")
    print(f"만듦: {out}  ({out.stat().st_size / 1_048_576:.1f}MB)")


# ---------------------------------------------------------------- 준비

def cmd_setup(_):
    if not tsbuild.setup_problems(tsbuild.modules_dir()):
        print(f"이미 준비됨: {tsbuild.modules_dir()}")
        return
    npm = shutil.which("npm")
    if not npm:
        die("Node.js 가 없다. 설치: winget install OpenJS.NodeJS.LTS (설치한 뒤 터미널을 새로 연다)")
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
    print(f"도구       {ROOT}\n보관 폴더  {HOME}")
    eds = {e.key: e for e in game.editions()}
    for key, title in (("edu", "에듀  "), ("bedrock", "베드락")):
        if key not in eds:
            print(f"{title}     찾지 못함")
            continue
        names = [p.dir.name for p in game.packs_in(eds[key].dev("BP"), "BP", "개발 팩", eds[key])]
        print(f"{title}     {eds[key].root}\n           개발 팩: {', '.join(names) or '(없음)'}")
    base = validate.BASELINE["script_modules"]["@minecraft/server"]
    print(f"기준선     @minecraft/server {base['max_verified']} — {base['근거']}")
    problems = tsbuild.setup_problems(tsbuild.modules_dir())
    if not shutil.which("node"):
        print("TypeScript Node.js 없음 — winget install OpenJS.NodeJS.LTS 뒤에 sm.py setup")
    elif problems:
        print(f"TypeScript sm.py setup 필요 — {'; '.join(problems)}")
    else:
        print(f"TypeScript {tsbuild.installed_version('typescript')} 준비됨")


def main():
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--world", help="월드 이름이나 폴더")
    ap.add_argument("--data", help="node_modules 를 둘 폴더")
    sub = ap.add_subparsers(dest="cmd", required=True)

    def command(name, fn, pack=None):
        p = sub.add_parser(name)
        p.set_defaults(fn=fn)
        if pack:
            p.add_argument("pack", nargs=None if pack == "required" else "?")
        return p

    command("doctor", cmd_doctor)
    command("setup", cmd_setup)
    command("world", cmd_world)
    command("check", cmd_check, "optional")
    command("build", cmd_build, "optional")
    command("backup", cmd_backup, "optional")
    new = command("new", cmd_new)
    new.add_argument("id")
    new.add_argument("--title")
    new.add_argument("--ns")
    new.add_argument("--story", action="store_true", help="대화창·목표 표시·길 안내·컷신·교사 메뉴·낱말 벽·문제판·모둠 대결·모둠 터·배경 소리가 든 견본으로 시작한다")
    new.add_argument("--author", default="stevecoding")
    new.add_argument("--edition", choices=["edu", "bedrock"], help="원본을 둘 에디션(기본: 에듀, 없으면 베드락)")
    apply = command("apply", cmd_apply, "required")
    sync = command("sync", cmd_sync, "required")
    sync.add_argument("--force", action="store_true", help="그쪽에서 고친 팩도 백업한 뒤 덮어쓴다")
    pack = command("pack", cmd_pack, "required")
    mcworld = command("mcworld", cmd_mcworld)
    for p in (apply, mcworld):
        p.add_argument("--closed", action="store_true", help="월드를 닫은 것을 확인했다")
    for p in (pack, mcworld):
        p.add_argument("--out", help="결과를 둘 폴더")
    for p in (sync, pack, mcworld):
        p.add_argument("--allow-errors", action="store_true", help="검증 오류가 있어도 진행한다")

    a = ap.parse_args()
    if a.data:
        os.environ["STEVEMAKER_DATA"] = str(Path(a.data).resolve())
    a.fn(a)


if __name__ == "__main__":
    main()
