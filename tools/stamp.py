#!/usr/bin/env python3
"""Regolith 필터: BP/scripts 의 __SM_BUILD__ 를 '팩 버전 · 빌드 시각' 으로 바꾼다.

게임이 예전 스크립트를 붙들고 있는지(캐시) 게임 안에서 /scriptevent <이름공간>:diag 로 확인하기 위한 것.
작업 폴더는 Regolith 의 임시 폴더(BP/ RP/ data/)이고, 원본(packs/)은 건드리지 않는다.
"""
import json
import sys
from datetime import datetime
from pathlib import Path

TOKEN = "__SM_BUILD__"


def main():
    bp = Path("BP")
    version = "?"
    try:
        header = json.loads((bp / "manifest.json").read_bytes().decode("utf-8-sig"))["header"]
        version = ".".join(str(n) for n in header["version"])
    except (OSError, ValueError, KeyError, TypeError):
        pass
    stamp = f"v{version} · {datetime.now():%m-%d %H:%M}"
    changed = 0
    for path in (bp / "scripts").rglob("*.js"):
        text = path.read_bytes().decode("utf-8-sig")
        if TOKEN in text:
            path.write_bytes(text.replace(TOKEN, stamp).encode("utf-8"))
            changed += 1
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
    print(f"빌드 표시: {stamp} ({changed}개 파일)")


if __name__ == "__main__":
    main()
