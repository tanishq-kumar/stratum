"""Runs the lessons that cannot run in a browser, in every combination of their red words, and saves what they gave to frames.json.

    python3 tools/capture.py PYTHON PYTHON_WITH_TORCH CLI_FOLDER BLOOD_PROJECT

The first two are Python programs with strtm installed. The CLI folder is the unpacked release. The Blood project is a
workspace with a package called hello that has stratum_core.
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from lessons import LESSONS
from marks import expand, name, states

HERE = Path(__file__).parent
python, torch, cli, project = sys.argv[1:]
SPY = '''
import json as _j, stratum as _s
_last = []
def _spy(f):
    def g(*a, **k):
        r = f(*a, **k)
        if isinstance(r, dict) and "nodes" in r: _last.append(r)
        return r
    return g
for _n in "layout layout_compound from_networkx dot_layout from_pytorch_fx from_onnx".split(): setattr(_s, _n, _spy(getattr(_s, _n)))
'''
SHOW = '''
_f = lambda r: {"nodes": [{"id": str(n["id"]), "name": n.get("label"), **{k: round(n[k], 2) for k in ("x", "y", "width", "height")}} for n in r["nodes"]],
    "edges": [{"id": str(i), "source": str(e["source"]), "target": str(e["target"]), "bends": [[round(v, 2) for v in b] for b in e.get("bends", [])]} for i, e in enumerate(r["edges"])]}
print("@@" + _j.dumps(_f(_last[-1])))
'''


def run(command, **more):
    p = subprocess.run(command, capture_output=True, text=True, timeout=100, **more)
    if p.returncode:
        raise SystemExit(f"{command}\n{p.stderr[-1500:]}")
    return p.stdout


def python_frame(code, program=python, cwd=None):
    out, frame = run([program, "-c", SPY + code + SHOW], cwd=cwd).split("@@")
    return {**json.loads(frame), "said": out.strip()}


def same_graph(widths, edges, **options):
    """The graph of the C and Blood programs, which print only positions, with its lines."""
    code = f"import stratum\nstratum.layout([dict(id=str(i), width=w, height=h) for i, (w, h) in enumerate({widths})], [dict(source=str(a), target=str(b)) for a, b in {edges}], **{options})"
    return python_frame(code)


def one(job):
    lesson, lang, state = job
    code = expand(lesson[lang], state)
    if lang == "py":
        if "picture" in lesson:
            folder = Path(cli) / ("run-" + name(state, lesson[lang]).replace(",", "-"))
            folder.mkdir(exist_ok=True)
            run([python, "-c", code], cwd=folder)
            return {"svg": (folder / lesson["picture"]).read_text()}
        return python_frame(code, torch if lesson["id"] == "pytorch" else python)
    if lang == "sh":
        out = json.loads(run(["bash", "-c", code.split("\n\n", 1)[1]], cwd=cli))
        return {"nodes": out["nodes"], "edges": [{**e, "bends": [[b["x"], b["y"]] for b in e["bends"]]} for e in out["edges"]], "style": "SPLINES" if state.get("style") else "ORTHOGONAL"}
    if lang == "c":
        (Path(cli) / "tree.c").write_text(code)
        said = run("cc -Wall -Werror tree.c -I. -L. -lstratum -Wl,-rpath,. -o tree && ./tree", shell=True, cwd=cli).strip()
        frame = same_graph([(100, 40)] * 3, [(0, 1), (0, 2)], direction="DOWN" if state["dir"] else "RIGHT", spacing_node_between_layers=40)
        assert said.split("\n") == [f"{n['id']}: {n['x']:g} {n['y']:g}" for n in frame["nodes"]], said
        return {**frame, "said": said}
    (Path(project) / "hello/main.blood").write_text(code + "\n")
    said = run(["blood", "run", "hello"], cwd=project).strip()
    if "picture" in lesson:
        return {"svg": said}
    count = [31, 63][state["count"]]
    frames = [
        same_graph([(40, 24)] * count, [((i - 1) // 2, i) for i in range(1, count)], direction="RIGHT" if state["dir"] else "DOWN", spacing_node_node=step * 10)
        for step in range(1, 6)
    ]
    for f, line in zip(frames, said.split("\n"), strict=True):
        wide, high = (max(n[a] + n[b] for n in f["nodes"]) + 12 for a, b in (("x", "width"), ("y", "height")))
        assert line.split(": ")[1] == f"{wide} by {high}", (line, wide, high)
    return {"frames": frames, "said": said}


jobs = [(x, lang, s) for x in LESSONS for lang in ("py", "sh", "c", "blood") if lang in x and ("cap" in x or (lang in ("py", "blood") and "picture" in x)) for s in states(x[lang])]
alone = [j for j in jobs if j[1] in ("c", "blood")]  # these write to one file
with ThreadPoolExecutor(4) as pool:
    done = dict(zip([id(j) for j in jobs if j not in alone], pool.map(one, [j for j in jobs if j not in alone])))
done |= {id(j): one(j) for j in alone}
frames = {}
for j in jobs:
    x, lang, state = j
    frames.setdefault(x["id"], {}).setdefault(lang, {})[name(state, x[lang])] = done[id(j)]
(HERE / "frames.json").write_text(json.dumps(frames, separators=(",", ":")))
print(len(jobs), "runs saved")
