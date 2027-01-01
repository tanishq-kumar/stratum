"""Writes guide/*.html, for people, and guide.md, for AI agents, from lessons.py and frames.json.

    python3 tools/guide.py
"""
import html
import json
import re
import urllib.parse
from pathlib import Path

import lessons as r
from changes import CHANGES
from marks import MARK, expand

ROOT = Path(__file__).parent.parent
SITE = "https://tanishq-kumar.github.io/stratum/"
FRAMES = json.loads((ROOT / "tools/frames.json").read_text())
LANGS = {"js": "js", "py": "python", "blood": "blood", "sh": "terminal", "c": "c"}
WORDS = {
    "js": r"import|from|await|const|let|for|of|new|return|if|else|function",
    "py": r"import|from|def|class|return|for|in|if|else|with|as|global|None",
    "c": r"int|void|double|uint32_t|size_t|if|for|return",
    "blood": r"namespace|pub|fn|let|mut|for|in|needs|fails",
    "sh": r"$^",
}
NOTE = {"js": r"//.*", "py": r"#.*", "c": r"//.*|#\w+", "blood": r"//.*", "sh": r"$^"}
plain = lambda s: html.unescape(re.sub(r"<a href=[\"'](.*?)[\"']>(.*?)</a>", r"\2", s).replace("<code>", "`").replace("</code>", "`"))
esc = lambda s: html.escape(s, quote=False)


def colour(code, lang):
    """Code as HTML, where each mark is a button that holds all of its values."""
    marks = []

    def keep(m):
        marks.append(m.groups())
        return chr(0xE000 + len(marks) - 1)

    token = re.compile(rf'({NOTE[lang]})|("(?:[^"\\\n]|\\.)*"|`[^`]*`|&lt;std\w+\.h&gt;)|(?<![\w.])({WORDS[lang]})(?!\w)')

    def tint(m):
        note, text, word = m.groups()
        return f"<s>{note}</s>" if note else f"<b>{text}</b>" if text else f"<i>{word}</i>"

    paint = lambda s: esc(s) if lang == "sh" else token.sub(tint, esc(s))

    def button(m):
        kind, key, body = marks[ord(m[0]) - 0xE000]
        if kind == "&":
            return f'<span class="more" data-with="{key}" hidden>{paint(body)}</span>'
        if kind == "+":
            label, text = body.split(":", 1)
            return f'<span class="more" data-with="{key}" hidden>{paint(text)}</span><button type="button" class="put" data-key="{key}" data-n="2" aria-pressed="false">{esc(label)}</button>'
        values = body.split("|")
        shown = "".join(f'<span{" hidden" if i else ""}{"" if v else " class=gone"}>{esc(v or values[0])}</span>' for i, v in enumerate(values))
        return f'<button type="button" class="flip" data-key="{key}" data-n="{len(values)}">{shown}</button>'

    return re.sub("[\ue000-\uf8ff]", button, paint(MARK.sub(keep, code)))


def menu(here):
    out = []
    for g, items in GROUPS.items():
        links = "".join(f'<li><a href="{i}.html"{" aria-current=page" if i == here else ""}>{esc(n)}</a></li>' for i, n, _ in items)
        out.append(f"<li><span>{g}</span><ul>{links}</ul></li>")
    return f'<ul>{"".join(out)}</ul>'


def shell(ident, title, about, body, script="guide.js"):
    """A page with the head, the menu and the footer of the changelog."""
    head, rest = (ROOT / "changelog.html").read_text().split("</head>")
    old_title, old_about = re.search(r"<title>(.*?)</title>", head)[1], re.search(r'name="description" content="(.*?)"', head)[1]
    url = f"{SITE}guide/{'' if ident == 'index' else ident + '.html'}"
    full = f"{title} - Stratum guide"
    head = head.replace(old_title, esc(full)).replace(old_about, html.escape(about)).replace(f"{SITE}changelog.html", url)
    head = re.sub(r'<link rel="(modulepreload|preload)" href="\./packages.*?>\n', "", head)
    if not script:
        head = re.sub(r'<link rel="modulepreload".*?>\n|<script type="module" src="changelog.js"></script>\n', "", head)
        head = head.replace('<script type="module" src="theme.js"></script>', '<script type="module" src="theme.js"></script>\n<script type="module">import { drip } from "../logo.js"; import { fold } from "../install.js"; fold(); drip();</script>')
    head = head.replace("changelog.js", script or "")
    data = {"@context": "https://schema.org", "@graph": [
        {"@type": "TechArticle", "@id": f"{url}#page", "url": url, "headline": title, "name": full, "description": about, "inLanguage": "en", "isPartOf": {"@id": f"{SITE}#site"}, "author": {"@id": f"{SITE}#author"}, "about": {"@id": f"{SITE}#software"}, "image": f"{SITE}card.png", "encoding": {"@type": "MediaObject", "contentUrl": f"{SITE}guide.md", "encodingFormat": "text/markdown"}},
        {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": u} for i, (n, u) in enumerate((("Stratum", SITE), ("Guide", f"{SITE}guide/"), (title, url)))]},
    ]}
    head = re.sub(r'<script type="application/ld\+json">.*?</script>', lambda _: f'<script type="application/ld+json">{json.dumps(data)}</script>', head, flags=re.S)
    head = head.replace('<link rel="icon"', f'<link rel="alternate" type="text/markdown" href="{SITE}guide.md" title="This guide as plain text">\n<link rel="icon"', 1)
    top = rest[rest.index("<svg"):rest.index("<main>")].replace(' aria-current="page"', "")
    foot = rest[rest.index("<footer>"):]
    here = ORDER.index(ident)
    step = lambda i, way: f'<a class="{way}" href="{ORDER[i]}.html"><small>{"before" if way == "back" else "next"}</small>{esc(NAMES[ORDER[i]])}</a>' if 0 <= i < len(ORDER) else "<span></span>"
    # Pages live one folder deeper than the changelog.
    up = lambda s: re.sub(r'(href|src)="(?!https?:|#|data:|\.\./)(?:\./)?([^"]+)"', r'\1="../\2"', s)
    page = f"""{up(head)}</head>
<body id="top" class="guide">
{up(top)}<div class="book">
  <details class="chapters" open><summary>guide: {esc(NAMES[ident])}</summary><nav aria-label="Guide">{menu(ident)}</nav></details>
  <main id="lesson">
{body}
    <nav class="turn" aria-label="Next and previous page">{step(here - 1, "back")}{step(here + 1, "on")}</nav>
  </main>
</div>
{up(foot)}"""
    (ROOT / f"guide/{ident}.html").write_text(page)


def changelog():
    """Puts the code of each version into the changelog, one tab per language."""
    page = ROOT / "changelog.html"
    s = page.read_text()
    for version, codes in CHANGES.items():
        at = version.replace(".", "")
        tabs = "".join(f'<label><input type="radio" name="lang-{at}" value="{k}"{" checked" if k == "js" else ""}>{LANGS[k]}</label>' for k in codes)
        shown = "".join(f'<pre class="sample" data-lang="{k}" role="region" aria-label="{version}: {LANGS[k]}" tabindex="0"{" hidden" if k != "js" else ""}><code>{colour(c, k)}</code></pre>' for k, c in codes.items())
        block = f'<!-- code {version} --><div class="head"><h3>{"what needs what" if version == "v0.1.0" else "the code"}</h3><fieldset class="tabs"><legend class="unseen">Language</legend>{tabs}</fieldset></div>\n      {shown}<!-- end -->'
        s, n = re.subn(rf"<!-- code {re.escape(version)} -->.*?<!-- end -->", lambda _: block, s, flags=re.S)
        assert n == 1, version
    page.write_text(s)


def home():
    """The same small example in three languages on the main page."""
    page = ROOT / "index.html"
    tabs = "".join(f'<label><input type="radio" name="use" value="{k}"{" checked" if k == "js" else ""}>{LANGS[k]}</label>' for k in r.HOME)
    shown = "".join(f'<pre class="sample" data-lang="{k}" role="region" aria-label="A small layout: {LANGS[k]}" tabindex="0"{" hidden" if k != "js" else ""}><code>{colour(c, k)}</code></pre>' for k, c in r.HOME.items())
    block = f'<!-- code plain --><div class="head"><h3>with anything else</h3><fieldset class="tabs"><legend class="unseen">Language</legend>{tabs}</fieldset></div>\n      {shown}<!-- end -->'
    s, n = re.subn(r"<!-- code plain -->.*?<!-- end -->", lambda _: block, page.read_text(), flags=re.S)
    assert n == 1
    page.write_text(s)


def lesson(x):
    langs = [k for k in LANGS if k in x]
    tabs = "".join(f'<label><input type="radio" name="lang" value="{k}"{" checked" if i == 0 else ""}>{LANGS[k]}</label>' for i, k in enumerate(langs))
    codes = "\n".join(
        f'<pre class="sample" id="code-{k}" role="region" aria-label="{esc(x["name"])}: {LANGS[k]}" tabindex="0"{" hidden" if i else ""}><code>{colour(x[k], k)}</code></pre>' for i, k in enumerate(langs)
    )
    what, do = x["scene"]
    points = "".join(f"<li><h3>{esc(a)}</h3><p>{b}</p></li>" for a, b in x["points"])
    data = {"codes": {k: x[k] for k in langs}, "phone": x["phone"] if "phone" in x else {}, "frames": FRAMES.get(x["id"], {})}
    install = ""
    if x["id"] == "index":
        choices = "".join(f'<label><input type="radio" name="install" value="{esc(r.INSTALL[k])}"{" checked" if k == "js" else ""}>{n}</label>' for k, n in (("js", "js"), ("py", "python"), ("blood", "blood"), ("agent", "agent")))
        install = f"""    <fieldset class="tabs"><legend class="unseen">Install with</legend>{choices}</fieldset>
    <button id="install" class="command" type="button"><code>{r.INSTALL["js"]}</code><span role="status">copy</span></button>
"""
    steps = ""
    if x.get("steps"):
        names = ("boxes", "layers", "order", "places", "lines")
        steps = '<div class="head"><div class="tabs" role="radiogroup" aria-label="Step">' + "".join(f'<label><input type="radio" name="step" value="{i}"{" checked" if not i else ""}>{i + 1} {n}</label>' for i, n in enumerate(names)) + '</div><button type="button" class="go" id="walk">play<i class="icon arrow"></i></button></div>'
    both = ""
    if "works" in x:
        lists = [f"<div><h3>{n}</h3><ul>{''.join(f'<li>{i}</li>' for i in x[k])}</ul></div>" for k, n in (("works", "works"), ("differs", "different or missing"))]
        both = f'<h2>Does it fit your app?</h2><div class="fit">{"".join(lists)}</div><p class="note">more detail in the <a href="{MOVING}">migration guide</a> on github. something else broke? <a href="{ISSUE}">tell me</a>.</p>'
    choose = ""
    if x["id"] == "index":
        why = {k["id"]: k["scene"][0] for k in r.LESSONS}
        pick = [("groups", "a system with parts inside parts"), ("ports", "a node editor with sockets"), ("agent", "a graph that grows live"), ("react-flow", "a React Flow app"), ("tree", "an org chart or a file tree"), ("svg", "a picture for a README"), ("pytorch", "a view of a machine learning model"), ("terminal", "a script, without any code")]
        assert all(k in why for k, _ in pick)
        choose = '<h2>What are you building?</h2><ul class="picks">' + "".join(f'<li><a class="row" href="{k}.html"><span>{t}</span><small>{esc(NAMES[k])}</small></a></li>' for k, t in pick) + "</ul>"
    body = f"""    <p class="where">{"guide" if x["id"] == "index" else x["group"]}</p>
    <h1>{esc(x["title"])}</h1>
    <p class="lead">{esc(x["lead"])}</p>
{install}    <p class="try">{esc(what)} <span>{esc(do)}</span></p>
    {steps}
    <div class="demo">
    <div class="stage" id="lab"><canvas aria-hidden="true"></canvas><div class="labels" role="group" aria-label="The graph of this page"></div><div class="notes" aria-hidden="true"></div><img id="picture" alt="The picture that the code made" hidden></div>
    <div class="told"><p id="status" aria-live="polite"></p><button type="button" class="go" id="again" hidden><i class="icon loop"></i>play again</button></div>
    <pre id="said" aria-label="What the code printed"></pre>
    <p id="problem" hidden></p>
    <div class="head"><fieldset class="tabs"><legend class="unseen">Language</legend>{tabs}</fieldset><div class="actions" role="group" aria-label="Code"><button type="button" id="edit" hidden><i class="icon plus"></i><span>write your own</span></button><button type="button" id="reset" disabled><i class="icon back"></i>start over</button></div></div>
    <noscript><style>.codes pre[hidden] {{ display: block !important; }} #lab, .actions, .copies {{ display: none; }}</style></noscript>
    <div class="codes">{codes}<span class="copies"><button type="button" id="copy">copy</button><span class="tip" role="status"></span></span></div>
    </div>
    <h2>What is going on</h2>
    <ol class="points">{points}</ol>
    {both}
    {choose}
    <script type="application/json" id="data">{json.dumps(data, separators=(",", ":")).replace("</", "<\\/")}</script>"""
    shell(x["id"], x["title"], f'{x["lead"][0].upper()}{x["lead"][1:]}', body)


ISSUE = "https://github.com/tanishq-kumar/stratum/issues/new?" + html.escape(urllib.parse.urlencode({"body": """**What happened?**


**What did you expect?**


**Your code, or a small graph that shows it**

```

```

**Language and Stratum version**

"""}, quote_via=urllib.parse.quote))
MOVING = "https://github.com/tanishq-kumar/stratum/blob/main/docs/drop-in-migration.md"
TONGUES = ("js", "py", "blood")


def spoken(names, tag="span"):
    """One text per language. Only the picked language is shown."""
    return "".join(f'<{tag} data-lang="{k}"{" hidden" if k != "js" else ""}>{esc(t) if t else "&#8212;"}</{tag}>' for k, t in zip(TONGUES, names))


def option(o):
    names = spoken((o["js"], o["py"], o["blood"]), "code")
    if "values" in o:
        pick = "".join(f'<label><input type="radio" name="{o["js"]}" value="{i}"{" checked" if not i else ""}><b>{spoken([t.strip(chr(34)) for t in v])}</b></label>' for i, v in enumerate(o["values"]))
        pick = f'<span class="values" role="radiogroup" aria-label="{o["js"]}">{pick}</span>'
    else:
        pick = f'<span class="kind">{spoken((o["kind"], o.get("kind_py", o["kind"]), o.get("kind_blood", o["kind"]) if o["blood"] else ""))}</span>'
    see = f' <a href="{o["see"]}.html">see it at work</a>' if "see" in o else ""
    return f'<li id="{o["js"]}"{"" if o["blood"] else " data-in='js py'"}><h3>{names}</h3>{pick}<p>{esc(o["text"])}{see}</p></li>'


def terms(items):
    return '<dl class="terms">' + "".join(f'<div data-in="{" ".join(k for k, n in zip(TONGUES, names) if n)}"><dt>{spoken(names, "code")}</dt><dd>{esc(what)}</dd></div>' for names, what in items) + "</dl>"


def reference():
    groups = "".join(f'<h2>{g}</h2><ul class="options">{"".join(option(o) for o in items)}</ul>' for g, items in r.OPTIONS)
    data = {"scene": r.SCENE, "options": [{k: o.get(k) for k in ("js", "py", "blood", "values", "groups")} for _, items in r.OPTIONS for o in items if "values" in o]}
    tabs = "".join(f'<label><input type="radio" name="lang" value="{k}"{" checked" if k == "js" else ""}>{LANGS[k]}</label>' for k in TONGUES)
    shell("options", "Every option", "All options of Stratum in JavaScript, Python and Blood. Click a value to see what it does, and copy the code.", f"""    <p class="where">look it up</p>
    <h1>Every option</h1>
    <p class="lead">you do not need any of them to start. each one is set to its first value.</p>
    <fieldset class="tabs"><legend class="unseen">Language</legend>{tabs}</fieldset>
    <p class="try">an order in a web shop. <span>click a value. the graph changes, and the code writes itself.</span></p>
    <div class="panel">
    <div class="desk"><div class="stage" id="lab"><canvas aria-hidden="true"></canvas><div class="labels" role="group" aria-label="The graph with the options you picked"></div><div class="notes" aria-hidden="true"></div></div>
    <div class="made"><pre class="sample" id="made" tabindex="0" aria-label="The code for these options"><code>layout(nodes, edges);</code></pre><span class="actions"><button type="button" id="copy"><span role="status">copy</span></button><button type="button" id="reset" disabled><i class="icon back"></i>start over</button></span></div></div>
    <div class="told"><p id="status" aria-live="polite"></p></div>
    <p id="problem" hidden></p>
    {groups}
    </div>
    <h2>Only in some functions</h2>
    {terms(r.MORE)}
    <h2>What you put on a box</h2>
    {terms(r.NODE)}
    <h2>What you put on a line</h2>
    {terms(r.EDGE)}
    <h2>What you get back</h2>
    {terms(r.RESULT)}
    <noscript><style>.options [data-lang][hidden], .terms [data-lang][hidden] {{ display: block !important; }} .desk, #lab {{ display: none; }}</style></noscript>
    <script type="application/json" id="data">{json.dumps(data, separators=(",", ":"))}</script>""", "options.js")
    more = lambda see: f'<a class="see" href="{see}.html">{esc(NAMES[see])}</a>' if see else ""
    fixed = lambda code: f'<pre class="sample" tabindex="0" aria-label="The fix"><code>{colour(code[1], code[0])}</code></pre>' if code else ""
    wrong = "".join(f'<li><h2>{esc(a)}</h2><div><p>{esc(b)}</p>{fixed(code)}{more(see)}</div></li>' for a, b, code, see in r.MISTAKES)
    shell("problems", "When it goes wrong", "Common problems with Stratum and how to fix them: overlapping boxes, ignored groups, a missing WASM file and more.", f"""    <p class="where">look it up</p>
    <h1>When it goes wrong</h1>
    <p class="lead">the things people run into first. something else? <a href="{ISSUE}">tell me on github</a>.</p>
    <ol class="fixes">{wrong}</ol>
    <p class="lead">not in the list? <a class="go" href="{ISSUE}"><i class="mini branch"></i>open an issue</a></p>""", False)
    names, rows = r.WHERE
    mark = lambda v: '<b>yes</b>' if v else '<span>no</span>'
    table = f'<div class="wide" role="region" aria-label="What works where" tabindex="0"><table><thead><tr><td></td>{"".join(f"<th scope=col>{n}</th>" for n in names)}</tr></thead><tbody>{"".join(f"<tr><th scope=row>{esc(w)}</th>{"".join(f"<td>{mark(v)}</td>" for v in has)}</tr>" for w, *has in rows)}</tbody></table></div>'
    parts = "".join(f"<h2>{g}</h2><dl>{"".join(f"<dt>{esc(a)}</dt><dd>{b}</dd>" for a, b in items)}</dl>" for g, items in r.LIMITS)
    shell("limits", "Limits and compatibility", "What Stratum cannot do yet, which features work in JavaScript, Python, Blood, C and the terminal, and how it compares to elkjs and dagre.", f"""    <p class="where">look it up</p>
    <h1>Limits and compatibility</h1>
    <p class="lead">what works where, and what does not work yet. better to know it now than after a week.</p>
    <h2>What works where</h2>
    {table}
    <p class="note">for an SVG in JavaScript, <a href="svg.html">this example</a> draws one itself, in a few lines.</p>
    {parts}""", False)


def text():
    rows = lambda items, head: "\n".join(["| " + " | ".join(head) + " |", "|" + " --- |" * len(head), *("| " + " | ".join(c.replace("|", "\\|") for c in x) + " |" for x in items)])
    fence = {"js": "js", "py": "python", "blood": "blood", "sh": "bash", "c": "c"}
    parts = []
    for x in r.LESSONS:
        codes = "\n\n".join(f"```{fence[k]}\n{expand(x[k])}\n```" for k in LANGS if k in x)
        points = "\n".join(f"- {a}: {plain(b)}" for a, b in x["points"])
        if "works" in x:
            points += "".join(f"\n\n{n}:\n\n" + "\n".join(f"- {plain(i)}" for i in x[k]) for k, n in (("works", "Works"), ("differs", "Different or missing")))
        parts.append(f"### {x['title']}\n\nLive: {SITE}guide/{x['id']}.html\n\n{x['lead']}\n\n{points}\n\n{codes}")
    four = ("JavaScript", "Python", "Blood", "What it is")
    names_row = lambda items: [[*(n or "-" for n in names), what] for names, what in items]

    def option_row(o):
        values = ", ".join(v[0].strip(chr(34)) + (f" ({v[2].split()[0]})" if v[0].startswith(chr(34)) else "") for v in o["values"]) if "values" in o else o["kind"]
        return [o["js"], o["py"], o["blood"] or "-", values if not (o.get("values") and o["values"][0][0][0] != chr(34)) else f'a number, {o["values"][0][0]}', o["text"].replace(" watch stock move.", "")]

    (ROOT / "guide.md").write_text(f"""# Stratum guide

Stratum is a layered (Sugiyama) graph layout engine. It takes boxes with sizes and the lines between them, and returns positions, line routes and label places. Drawing is up to you, except for `to_svg()` in Python and Blood and `--svg` in the terminal. Version 0.3.0, MIT license.

- JavaScript and TypeScript: `{r.INSTALL["js"]}`
- Python 3.11 or newer: `{r.INSTALL["py"]}`, then `import stratum`
- Blood: `{r.INSTALL["blood"]}`

Every example below was run with version 0.3.0. Where an example has more than one language, all of them give the same positions.

## Pick a function

| You have | JavaScript | Python |
| --- | --- | --- |
| boxes and lines, no groups | `layout()` | `stratum.layout()` |
| boxes inside groups | `layoutCompound()` | `stratum.layout_compound()` |
| React Flow nodes and edges | `reactFlow()` | `stratum.react_flow()` |
| an Obsidian .canvas file | `jsonCanvas()` | `stratum.json_canvas()` |
| a box that someone dragged, and all places should stay | `routeEdges()`, `routeReactFlow()` | `stratum.route_edges()`, `stratum.route_react_flow()` |
| thousands of boxes, as arrays of numbers | `layoutBuffers()` | `stratum.layout_buffers()` |
| one big graph that is laid out again and again | `createGraph()` | `stratum.layout_buffers()` |
| a NetworkX, DOT, PyTorch FX or ONNX graph | - | `from_networkx()`, `dot_layout()`, `from_pytorch_fx()`, `from_onnx()` |
| a graph without a direction | not supported, use another library | not supported |

## Rules

- In JavaScript, call `await initStratum()` once, before the first layout. After that every call is synchronous.
- Give every box a `width` and `height` in pixels, as large as you draw it. Leave out the size of a group: it grows to fit.
- `x` and `y` are the top left corner. `layout()` and `layoutCompound()` return absolute positions, `reactFlow()` returns positions relative to the parent.
- After an edit, pass the last result as `previous`, so boxes that share a layer keep their order. It is ignored in graphs with groups, like `layerConstraint`.
- When someone drags a box, do not lay out again. Call `routeEdges()` with `previous` and `dragging: true` at every step, and once without `dragging` after the drop. No box moves.
- Do not guess options. The ones that most apps need are all listed here.

## Options

The first value is the default.

{rows([option_row(o) for _, items in r.OPTIONS for o in items], ("JavaScript", "Python", "Blood", "Values", "What it does"))}

In Blood, start with `stratum_core.default_options()`, change its fields, and use the numbers. What only some graphs need is named in the call, such as `parents: parents`, `group_padding: 20.0` or `previous: previous`. `stratum_core.layout()` returns the whole result. To lay out graphs many times per second, use `layout_flat_with_workspace()`, which reuses its memory.

Only in some functions:

{rows(names_row(r.MORE), four)}

On a box:

{rows(names_row(r.NODE), four)}

On a line:

{rows(names_row(r.EDGE), four)}

What you get back:

{rows(names_row(r.RESULT), four)}

In Python, `react_flow()` and `json_canvas()` keep the field names of React Flow and JSON Canvas.

## Lessons

{(chr(10) * 2).join(parts)}

## Limits and compatibility

{rows([[w, *("yes" if v else "no" for v in has)] for w, *has in r.WHERE[1]], ("", *r.WHERE[0]))}

{chr(10).join(f"- {a}: {plain(b)}" for _, items in r.LIMITS for a, b in items)}

## When it goes wrong

{chr(10).join(f"- {a}: {b}" + (" `" + "` `".join(code[1].split(chr(10))) + "`" if code else "") for a, b, code, _ in r.MISTAKES)}

## More

- [React Flow, with ports, drawn routes and labels](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/docs/react-flow.md)
- [TypeScript types](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/packages/js/src/index.d.ts)
- [README](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/README.md)
""")


GROUPS = {}
for x in r.LESSONS:
    GROUPS.setdefault(x["group"], []).append((x["id"], x["name"], x["title"]))
GROUPS["look it up"] = [("options", "every option", ""), ("limits", "limits and compatibility", ""), ("problems", "when it goes wrong", "")]
ORDER = [i for items in GROUPS.values() for i, _, _ in items]
NAMES = {i: n for items in GROUPS.values() for i, n, _ in items}

changelog()
home()
for x in r.LESSONS:
    lesson(x)
reference()
text()
places = ["", *(f"guide/{'' if i == 'index' else i + '.html'}" for i in ORDER), "playground.html", "models.html", "changelog.html"]
day = re.search(r"<lastmod>(.*?)</lastmod>", (ROOT / "sitemap.xml").read_text())[1]
(ROOT / "sitemap.xml").write_text(
    '<?xml version="1.0" encoding="UTF-8"?>\n<!-- Stratum by Tanishq Kumar: https://tanishq.life/ and https://x.com/tanishqlife -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + "".join(f"  <url>\n    <loc>{SITE}{p}</loc>\n    <lastmod>{day}</lastmod>\n  </url>\n" for p in places) + "</urlset>\n"
)
print(len(ORDER), "pages and guide.md written")
