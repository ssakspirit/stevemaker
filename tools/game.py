"""게임 폴더 다루기: 에디션, 개발 팩, 월드.

팩의 원본은 게임의 development_*_packs 폴더에 있다. 여기서는 찾고 읽기만 하고, 쓰는 일은 sm.py 의 명령이 한다.
"""
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

import validate

EDU_DEFAULT = Path(os.environ.get("APPDATA", "")) / "Minecraft Education Edition/games/com.mojang"
EDU_STORE = Path(os.environ.get("LOCALAPPDATA", "")) / "Packages/Microsoft.MinecraftEducationEdition_8wekyb3d8bbwe/LocalState/games/com.mojang"
BEDROCK_USERS = Path(os.environ.get("APPDATA", "")) / "Minecraft Bedrock/Users"

KINDS = {"BP": "behavior_packs", "RP": "resource_packs"}
WORLD_LISTS = {"BP": "world_behavior_packs.json", "RP": "world_resource_packs.json"}
# 팩에 함께 있어도 게임·배포에는 필요 없는 것
SKIP_DIRS = {"node_modules", "__pycache__"}
SKIP_FILES = {"claude.md", "claude.local.md", "tsconfig.json", "package.json", "package-lock.json"}
SKIP_SUFFIXES = {".ts", ".code-workspace"}


class Edition:
    def __init__(self, key, title, root, world_roots):
        self.key, self.title, self.root, self.world_roots = key, title, root, world_roots

    def dev(self, kind):
        return self.root / f"development_{KINDS[kind]}"


def editions():
    """이 PC 에 있는 에디션. 에듀가 먼저다(기준선). 환경 변수 COM_MOJANG_EDU, COM_MOJANG 으로 자리를 바꿀 수 있다."""
    found = []
    env = os.environ.get("COM_MOJANG_EDU")
    for root in [Path(env)] if env else [EDU_DEFAULT, EDU_STORE]:
        if root.is_dir():
            found.append(Edition("edu", "에듀", root, [root / "minecraftWorlds"]))
            break
    env = os.environ.get("COM_MOJANG")
    root = Path(env) if env else BEDROCK_USERS / "Shared/games/com.mojang"
    if root.is_dir():
        # 베드락은 개발 팩은 Shared 에, 월드는 계정별 폴더에 둔다.
        worlds = [root / "minecraftWorlds"] if env else sorted(BEDROCK_USERS.glob("*/games/com.mojang/minecraftWorlds"))
        found.append(Edition("bedrock", "베드락", root, worlds))
    return found


def read_json(path):
    """주석과 BOM 이 있어도 읽는다. 없거나 깨졌으면 None."""
    try:
        return json.loads(validate.strip_comments(path.read_bytes().decode("utf-8-sig")))
    except (OSError, ValueError):
        return None


def version_text(v):
    return ".".join(str(n) for n in v) if isinstance(v, list) else str(v)


# ---------------------------------------------------------------- 팩

class Pack:
    def __init__(self, path, kind, place, edition=None):
        self.dir, self.kind, self.place, self.edition = path, kind, place, edition
        man = read_json(path / "manifest.json")
        self.manifest = man if isinstance(man, dict) else {}
        header = self.manifest.get("header") or {}
        self.uuid = str(header.get("uuid", "")).lower()
        self.version = header.get("version", "?")
        self.name = str(header.get("name", path.name))

    @property
    def where(self):
        return f"{self.edition.title} {self.place}" if self.edition else self.place


def packs_in(folder, kind, place, edition=None):
    if not folder.is_dir():
        return []
    return [Pack(p, kind, place, edition) for p in sorted(folder.iterdir()) if (p / "manifest.json").is_file()]


def dev_packs(kind, only=None):
    return [p for ed in editions() if only in (None, ed.key) for p in packs_in(ed.dev(kind), kind, "개발 팩", ed)]


def all_packs(kind, world=None):
    """찾는 순서: 개발 팩(에듀 → 베드락) → 월드 안 → 게임에 설치된 팩."""
    found = dev_packs(kind)
    if world:
        found += packs_in(world.dir / KINDS[kind], kind, "월드 안")
    for ed in editions():
        found += packs_in(ed.root / KINDS[kind], kind, "설치된 팩", ed)
    return found


def short_name(name):
    """'바다 BP', 'Sea_BP', 'BitnuriBP' → 앞부분만."""
    return re.sub(r"[ _-]*(BP|RP)$", "", name.strip(), flags=re.I).lower()


def partner_rp(bp):
    """BP 와 짝인 RP. manifest 의 dependencies 로 찾고, 없으면 폴더 이름으로 찾는다."""
    folder = bp.dir.parent.parent / bp.dir.parent.name.replace("behavior_packs", "resource_packs")
    rps = packs_in(folder, "RP", bp.place, bp.edition)
    linked = {str(d.get("uuid", "")).lower() for d in bp.manifest.get("dependencies") or [] if d.get("uuid")}
    for rp in rps:
        if rp.uuid and rp.uuid in linked:
            return rp
    named = [rp for rp in rps if short_name(rp.dir.name) == short_name(bp.dir.name) and re.search(r"RP$", rp.dir.name, re.I)]
    return named[0] if named else None


def shipped_files(root):
    """게임과 배포에 들어가는 파일만. TypeScript 원본, 작업 메모, 숨김 파일은 뺀다."""
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root)
        if any(part.startswith(".") or part in SKIP_DIRS for part in rel.parts):
            continue
        if path.is_file() and path.name.lower() not in SKIP_FILES and path.suffix.lower() not in SKIP_SUFFIXES:
            yield path, rel


def digest(root, files=None):
    h = hashlib.sha256()
    for path, rel in files if files is not None else shipped_files(root):
        h.update(rel.as_posix().encode() + b"\0" + hashlib.sha256(path.read_bytes()).digest())
    return h.hexdigest()


# ---------------------------------------------------------------- 월드

class World:
    def __init__(self, path):
        self.dir = path.resolve()
        try:
            self.name = (path / "levelname.txt").read_bytes().decode("utf-8-sig", "replace").strip() or path.name
        except OSError:
            self.name = path.name
        self.edition = next((ed for ed in editions()
                             if any(self.dir.is_relative_to(r.resolve()) for r in ed.world_roots)), None)

    def applied(self, kind):
        """[(uuid, 버전)] — 월드에 적용된 팩."""
        data = read_json(self.dir / WORLD_LISTS[kind])
        return [(str(e.get("pack_id", "")).lower(), e.get("version")) for e in data or [] if isinstance(e, dict)]

    def copies(self, kind, uuid):
        """이 월드가 쓸 수 있는 같은 UUID 의 팩들. 다른 에디션의 개발 팩은 이 월드가 읽지 못하므로 뺀다."""
        return [p for p in all_packs(kind, self) if p.uuid == uuid
                and (p.edition is None or self.edition is None or p.edition.key == self.edition.key)]


def worlds():
    found = []
    for ed in editions():
        for root in ed.world_roots:
            if root.is_dir():
                found += [p for p in root.iterdir() if (p / "level.dat").is_file()]
    return [World(p) for p in sorted(found, key=lambda p: (p / "level.dat").stat().st_mtime, reverse=True)]


def world_here(start):
    start = Path(start).resolve()
    return next((World(d) for d in (start, *start.parents) if (d / "level.dat").is_file()), None)


def game_running():
    if os.name != "nt":
        return False
    out = subprocess.run(["tasklist", "/NH", "/FO", "CSV"], capture_output=True, text=True, errors="replace").stdout
    return any(line.lower().startswith('"minecraft') for line in out.splitlines())


def world_locked(world):
    """다른 프로그램이 db 의 파일을 붙들고 있는가.

    에듀는 월드를 열고 있는 동안 db 의 .log 와 MANIFEST 를 잠근다(1.26.34 실측, docs/facts.md). LOCK 파일은 만들지 않는다.
    베드락은 재 보지 않았으므로, 베드락 월드에서는 False 라고 해서 닫혀 있다고 믿지 않는다.
    """
    db = world.dir / "db"
    for path in db.iterdir() if db.is_dir() else ():
        try:
            if path.is_file():
                with open(path, "r+b"):
                    pass
        except OSError:
            return True
    return False
