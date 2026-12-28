"""가짜 게임 폴더에서 sm.py 를 실제로 실행해 본다. 진짜 게임 폴더는 건드리지 않는다.

  python -m unittest discover tests      (먼저 sm.py setup)
"""
import itertools
import json
import re
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

SM = Path(__file__).resolve().parent.parent / "tools" / "sm.py"


class GameFolder(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="sm 시험 ")
        self.addCleanup(tmp.cleanup)
        self.top = Path(tmp.name)
        self.edu, self.bedrock, self.home = self.top / "edu", self.top / "bedrock", self.top / "home"
        self.world = self.make_world(self.edu, "Ab1=", "바다 탐험")
        self.bedrock.mkdir()
        self.env = {**os.environ, "COM_MOJANG_EDU": str(self.edu), "COM_MOJANG": str(self.bedrock),
                    "STEVEMAKER_HOME": str(self.home), "PYTHONUTF8": "1"}

    def make_world(self, root, folder, name):
        w = root / "minecraftWorlds" / folder
        (w / "db").mkdir(parents=True)
        (w / "db" / "000001.ldb").write_bytes(b"data")
        (w / "level.dat").write_bytes(b"level")
        (w / "levelname.txt").write_text(name, encoding="utf-8")
        (w / "MEMO.md").write_text("작업 메모", encoding="utf-8")
        return w

    def sm(self, *args, ok=True, cwd=None):
        run = subprocess.run([sys.executable, str(SM), *args], cwd=cwd or self.world, env=self.env,
                             capture_output=True, text=True, encoding="utf-8")
        out = run.stdout + run.stderr
        self.assertEqual(run.returncode == 0, ok, out)
        return out

    def new(self):
        self.sm("new", "sea", "--title", "바다", "--ns", "se")
        self.bp = self.edu / "development_behavior_packs" / "sea BP"
        self.rp = self.edu / "development_resource_packs" / "sea RP"

    def names(self, path):
        with zipfile.ZipFile(path) as z:
            return set(z.namelist())

    def test_new_apply_and_world(self):
        self.new()
        main = (self.bp / "scripts/main.js").read_text(encoding="utf-8")
        self.assertTrue(main.startswith("// stevemaker 가 만든 파일"))
        self.assertIn("v0.1.0 · ", (self.bp / "scripts/core.js").read_text(encoding="utf-8"))
        self.assertEqual({p.name for p in self.world.iterdir()}, {"db", "level.dat", "levelname.txt", "MEMO.md"})
        self.sm("apply", "sea")
        self.sm("apply", "sea")  # 두 번 해도 한 번만 들어간다
        uid = json.loads((self.bp / "manifest.json").read_text(encoding="utf-8"))["header"]["uuid"]
        entries = json.loads((self.world / "world_behavior_packs.json").read_text(encoding="utf-8"))
        self.assertEqual(entries, [{"pack_id": uid, "version": [0, 1, 0]}])
        out = self.sm("world", cwd=self.world / "db")
        self.assertIn("바다 탐험", out)
        self.assertIn("sea BP", out)
        self.assertIn("통과", self.sm("check"))
        self.sm("new", "sea", ok=False)

    def test_new_story(self):
        self.sm("new", "isle", "--title", "섬", "--ns", "is", "--story")
        bp = self.edu / "development_behavior_packs" / "isle BP"
        rp = self.edu / "development_resource_packs" / "isle RP"
        for path in [*bp.rglob("*"), *rp.rglob("*")]:
            self.assertNotIn("__NS__", path.name)
            if path.suffix == ".png":
                self.assertTrue(path.read_bytes().startswith(b"\x89PNG"))
            elif path.suffix == ".ogg":
                self.assertTrue(path.read_bytes().startswith(b"OggS"))
            elif path.is_file():
                self.assertNotRegex(path.read_text(encoding="utf-8"), r"__(NS|TITLE|ID)__|smtest", str(path))
        # 교사 메뉴에 필요한 모듈을 요구한다
        modules = [d.get("module_name") for d in json.loads((bp / "manifest.json").read_text(encoding="utf-8"))["dependencies"]]
        self.assertIn("@minecraft/server-ui", modules)
        # 스크립트가 트는 소리 파일이 있다
        sounds = json.loads((rp / "sounds/sound_definitions.json").read_text(encoding="utf-8"))["sound_definitions"]
        for sound in sounds.values():
            self.assertTrue((rp / f"{sound['sounds'][0]['name']}.ogg").is_file())
        # 아이템 그림이 있다
        icons = json.loads((rp / "textures/item_texture.json").read_text(encoding="utf-8"))["texture_data"]
        for item in (bp / "items").glob("*.json"):
            icon = json.loads(item.read_text(encoding="utf-8"))["minecraft:item"]["components"]["minecraft:icon"]
            self.assertTrue((rp / f"{icons[icon]['textures']}.png").is_file())
        # 화면 파일과 직접 만든 모형·그림이 있다
        for ui in json.loads((rp / "ui/_ui_defs.json").read_text(encoding="utf-8"))["ui_defs"]:
            self.assertTrue((rp / ui).is_file())
        models = "".join(f.read_text(encoding="utf-8") for f in (rp / "models").rglob("*.json"))
        for entity in (rp / "entity").glob("*.json"):
            look = json.loads(entity.read_text(encoding="utf-8"))["minecraft:client_entity"]["description"]
            for texture in look.get("textures", {}).values():
                self.assertTrue("is_" not in texture or (rp / f"{texture}.png").is_file(), texture)
            for geometry in look.get("geometry", {}).values():
                self.assertTrue(".is." not in geometry or f'"{geometry}"' in models, geometry)
        # 문제판: 칸이 모두 판 안에 있고, 로봇이 처음부터 답에 서 있지 않다
        table = (bp / "scripts/problems.ts").read_text(encoding="utf-8")
        problems = re.findall(r"start: (\[.*?\]), answers: (\[\[.*?\]\])(?:, yellow: (\[\[.*?\]\]))?", table)
        self.assertEqual(len(problems), table.count("hint: \""))
        for start, answers, yellow in problems:
            cells = [json.loads(start), *json.loads(answers), *json.loads(yellow or "[]")]
            self.assertTrue(all(1 <= n <= 6 for cell in cells for n in cell))
            self.assertNotIn(json.loads(start), json.loads(answers))
        # 모둠 대결: 문제마다 고를 것 셋이 서로 다르고, 답을 보여 줄 때의 까닭이 있다
        table = (bp / "scripts/quiz.ts").read_text(encoding="utf-8")
        quizzes = re.findall(r'\{ text: "(.+?)", choices: (\[.+?\]), why: "(.+?)" \}', table)
        self.assertEqual(len(quizzes), table.count("why: \""))
        for _, choices, _ in quizzes:
            self.assertEqual(len(set(json.loads(choices))), 3)
        # 로봇 가르치기: 예시를 모두 바르게 가르치면 처음 보는 물건을 다 맞힌다(아니면 끝낼 수 없다). 그림도 다 있다
        table = (bp / "scripts/things.ts").read_text(encoding="utf-8")
        things = [(side, json.loads(traits)) for side, traits in re.findall(r'side: "(\w+)", traits: (\[.+?\]) \}', table)]
        teach, unseen = things[:8], things[8:]
        self.assertEqual(len(unseen), 6)
        for side, traits in unseen:
            same = [sum(a == b for a, b in zip(traits, t)) for _, t in teach]
            self.assertEqual({s for (s, _), n in zip(teach, same) if n == max(same)}, {side}, traits)
        for n in range(len(things)):
            self.assertTrue((rp / f"textures/entity/is_card{n}.png").is_file())
        # 빈 틀 채우기: "가장 적게" 문제의 블록 수가 정말 가장 적다(앞·옆에서 본 모양이 같은 모든 경우를 센다)
        table = (bp / "scripts/shapes.ts").read_text(encoding="utf-8")
        least = re.findall(r'shape: (\["\d{4}"(?:, "\d{4}"){3}\]), count: (\d+)', table)
        self.assertEqual(len(least), len(re.findall(r"count: \d", table)))
        for shape, count in least:
            rows = [[int(n) for n in row] for row in json.loads(shape)]
            front, side = [max(c) for c in zip(*rows)], [max(r) for r in rows]
            cells = [(v, u) for v in range(4) for u in range(4) if rows[v][u]]
            sums = []
            for heights in itertools.product(*[range(1, min(side[v], front[u]) + 1) for v, u in cells]):
                at = dict(zip(cells, heights))
                if all(max((at.get((v, u), 0) for v in range(4))) == front[u] for u in range(4)) and \
                        all(max((at.get((v, u), 0) for u in range(4))) == side[v] for v in range(4)):
                    sums.append(sum(heights))
            self.assertEqual(min(sums), int(count))
        # 버튼이 가리키는 장면(또는 스크립트의 links)이 모두 있다
        scenes = [s for f in (bp / "dialogue").glob("*.json")
                  for s in json.loads(f.read_text(encoding="utf-8"))["minecraft:npc_dialogue"]["scenes"]]
        tags = {s["scene_tag"] for s in scenes} | {"end", "haneul.tour", "tidal.next", "wall.next", "plot.finish"}
        for s in scenes:
            self.assertEqual(s["on_close_commands"], [f"/scriptevent is:closed {s['scene_tag']}"])
            for b in s["buttons"]:
                self.assertIn(b["commands"][0].removeprefix("/scriptevent is:talk "), tags)
        self.assertIn("오류 0 · 경고 0", self.sm("check", "isle"))

    def test_build_stops_and_keeps_old_js(self):
        self.new()
        js = self.bp / "scripts/main.js"
        before = js.read_bytes()
        ts = self.bp / "scripts/main.ts"
        good = ts.read_text(encoding="utf-8")
        ts.write_text(good + "\nconst x: number = 'a';\n", encoding="utf-8")
        self.assertIn("TS2322", self.sm("build", "sea", ok=False))
        ts.write_text(good + "\nworld.afterEvents.chatSend;\n", encoding="utf-8")
        self.assertIn("chatSend", self.sm("build", "sea", ok=False))
        ts.write_text(good + "\nexport const CustomForm = 1;\n", encoding="utf-8")  # 에듀에서 창이 뜨지 않는 DDUI
        self.assertIn("에듀에서 동작하지 않는다", self.sm("build", "sea", ok=False))
        self.assertEqual(js.read_bytes(), before)
        ts.write_text(good + "\nexport const depth: number = 7;\n", encoding="utf-8")
        self.assertIn("반영되지 않은", self.sm("check", "sea"))
        self.sm("apply", "sea", "--closed", ok=False)
        self.sm("build", "sea")
        self.assertIn("depth = 7", js.read_text(encoding="utf-8"))
        # 사람이 쓴 .js 는 덮어쓰지 않는다
        js.write_text("// 내가 쓴 것\n", encoding="utf-8")
        self.assertIn("사람이 쓴", self.sm("build", "sea", ok=False))
        self.assertEqual(js.read_text(encoding="utf-8"), "// 내가 쓴 것\n")

    def test_area_schedule_is_noted(self):
        self.new()
        functions = self.bp / "functions"
        (functions / "far.mcfunction").write_text("say 도착\n", encoding="utf-8")
        self.assertNotIn("on_area_loaded", self.sm("check", "sea"))
        (functions / "wait.mcfunction").write_text("schedule on_area_loaded add 0 0 0 1 1 1 far\n", encoding="utf-8")
        self.assertIn("on_area_loaded", self.sm("check", "sea"))  # 참고일 뿐 멈추지 않는다

    def test_sync_protects_other_edition(self):
        self.new()
        self.sm("sync", "sea")
        target = self.bedrock / "development_behavior_packs" / "sea BP"
        self.assertTrue((target / "scripts/main.js").is_file())
        self.assertFalse(list(target.rglob("*.ts")))
        func = self.bp / "functions/se/info.mcfunction"
        func.rename(func.with_name("hello.mcfunction"))
        self.sm("sync", "sea")
        self.assertEqual([p.name for p in (target / "functions/se").iterdir()], ["hello.mcfunction"])
        (target / "functions/se/hello.mcfunction").write_text("say 그쪽에서 고침\n", encoding="utf-8")
        self.sm("sync", "sea", ok=False)
        self.assertIn("그쪽에서", (target / "functions/se/hello.mcfunction").read_text(encoding="utf-8"))
        self.sm("sync", "sea", "--force")
        self.assertTrue(list((self.home / "backups").rglob("*.zip")))
        # 베드락 월드에는 베드락 쪽 복사본을 적용한다. 복사본이 옛것이면 멈춘다
        w = self.make_world(self.bedrock, "Zz=", "베드락 월드")
        self.sm("apply", "sea", "--closed", cwd=w)
        self.assertTrue((w / "world_behavior_packs.json").is_file())
        func.with_name("hello.mcfunction").write_text("say 새 내용\n", encoding="utf-8")
        self.sm("apply", "sea", "--closed", ok=False, cwd=w)

    def test_pack_backup_mcworld(self):
        self.new()
        self.sm("apply", "sea", "--closed")
        (self.bp / "CLAUDE.md").write_text("메모", encoding="utf-8")
        self.sm("pack", "sea")
        names = self.names(self.home / "dist/sea-0.1.0.mcaddon")
        self.assertIn("sea BP/scripts/main.js", names)
        self.assertIn("sea RP/manifest.json", names)
        self.assertFalse([n for n in names if n.endswith((".ts", ".md"))])
        self.sm("backup", "sea")
        self.assertIn("바뀐 것이 없다", self.sm("backup"))
        saved = self.names(next((self.home / "backups/sea BP").glob("*.zip")))
        self.assertIn("development_behavior_packs/sea BP/scripts/main.ts", saved)
        # 월드 안에 옛 사본이 있으면 개발 팩으로 바꿔 넣는다
        old = self.world / "behavior_packs" / "옛 사본"
        old.mkdir(parents=True)
        (old / "manifest.json").write_bytes((self.bp / "manifest.json").read_bytes())
        self.assertIn("서로 다르다", self.sm("world"))
        self.sm("mcworld", "--closed")
        names = self.names(next((self.home / "dist").glob("*.mcworld")))
        self.assertLessEqual({"level.dat", "db/000001.ldb", "world_behavior_packs.json",
                              "behavior_packs/sea BP/scripts/main.js", "resource_packs/sea RP/manifest.json"}, names)
        self.assertFalse([n for n in names if "옛 사본" in n or n.endswith((".ts", ".md"))])

    @unittest.skipUnless(os.name == "nt", "Windows 파일 잠금")
    def test_open_world_is_left_alone(self):
        self.new()
        script = f"$f=[IO.File]::Open('{self.world / 'db' / '000001.ldb'}','Open','ReadWrite','Read'); 'ok'; [Console]::In.ReadLine()"
        holder = subprocess.Popen(["powershell", "-NoProfile", "-Command", script], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        try:
            holder.stdout.readline()
            self.assertIn("열고 있다", self.sm("apply", "sea", "--closed", ok=False))
            self.sm("mcworld", "--closed", ok=False)
            self.assertFalse((self.world / "world_behavior_packs.json").exists())
        finally:
            holder.communicate(b"\n")


if __name__ == "__main__":
    unittest.main()
