"""Writes guide.html, for people, and guide.md, for AI agents, from the examples in recipes.py.

    python3 tools/guide.py
"""
import html
import json
import re
from pathlib import Path

import recipes as r

ROOT = Path(__file__).parent.parent
SITE = "https://tanishq-kumar.github.io/stratum/"
TITLE = "Guide: lay out any graph with Stratum"
ABOUT = "Live examples you can edit: trees, groups, ports, labels, an AI agent at work, React Flow and more, in JavaScript and Python."
WORDS = {
    "js": r"import|from|await|const|let|for|of|new|return|if|else|function",
    "py": r"import|from|def|class|return|for|in|if|else|with|as|global|None",
    "c": r"int|void|double|uint32_t|size_t|if|for|return",
    "sh": r"$^",
}
NOTE = {"js": r"//.*", "py": r"#.*", "c": r"//.*|#\w+", "sh": r"$^"}


def esc(text):
    return html.escape(text, quote=False)


def colour(code, lang):
    token = re.compile(rf'({NOTE[lang]})|("(?:[^"\\]|\\.)*"|`[^`]*`|&lt;std\w+\.h&gt;)|\b({WORDS[lang]})\b')
    if lang == "sh":
        return esc(code)

    def mark(m):
        note, text, word = m.groups()
        return f"<s>{note}</s>" if note else f"<b>{text}</b>" if text else f"<i>{word}</i>"

    return token.sub(mark, esc(code))


def block(code, lang, name, label):
    return (
        f'<div class="codes"><pre class="sample" id="{name}" role="region" aria-label="{esc(label)}" tabindex="0">'
        f"<code>{colour(code, lang)}</code></pre>"
        f'<span class="copies"><button type="button" class="copy" data-from="{name}">copy</button><span class="tip" role="status"></span></span></div>'
    )


def recipe(x, first):
    keys = "".join(
        f'<button type="button" class="key" aria-pressed="false" data-swap="{html.escape(json.dumps(list(zip(t[1::2], t[2::2]))))}">{esc(t[0])}</button>'
        for t in x["tries"]
    )
    tabs = "".join(
        f'<label><input type="radio" name="lang-{x["id"]}" value="{v}"{" checked" if v == "js" else ""}>{n}</label>'
        for v, n in (("js", "js"), ("py", "python"))
    )
    return f"""    <article class="recipe{" on" if first else ""}" id="{x["id"]}" aria-labelledby="t-{x["id"]}">
      <div class="about"><h2 id="t-{x["id"]}">{esc(x["title"])}</h2><p>{esc(x["text"])}</p></div>
      <div class="head"><div class="tabs" role="radiogroup" aria-label="Language">{tabs}</div><div class="tries" role="group" aria-label="Try a change">{keys}<button type="button" class="undo" disabled><i class="icon back"></i>undo all</button></div></div>
      <div class="js-code">{block(x["js"], "js", f"js-{x['id']}", f"{x['name']} in JavaScript")}</div>
      <div class="py-code">{block(x["py"], "py", f"py-{x['id']}", f"{x['name']} in Python")}</div>
    </article>"""


def table(rows, head):
    top = "".join(f'<th scope="col">{h}</th>' for h in head)
    body = "".join(
        "<tr>" + "".join(
            f'<th scope="row"><code>{esc(c)}</code></th>' if i == 0 else f'<td data-name="{head[i]}">{"<code>" + esc(c) + "</code>" if i == 1 else c}</td>'
            for i, c in enumerate(row)
        ) + "</tr>\n"
        for row in rows
    )
    return f'<div class="wide"><table><thead><tr>{top}</tr></thead><tbody>\n{body}</tbody></table></div>'


def page():
    old = (ROOT / "changelog.html").read_text()
    head, rest = old.split("</head>")
    # The head, the menu and the footer are those of the changelog.
    title = re.search(r"<title>(.*?)</title>", head)[1]
    about = re.search(r'name="description" content="(.*?)"', head)[1]
    head = head.replace(title, TITLE).replace(about, ABOUT).replace("changelog.html", "guide.html").replace("changelog.js", "guide.js")
    head = head.replace('<link rel="icon"', f'<link rel="alternate" type="text/markdown" href="{SITE}guide.md" title="This guide as plain text">\n<link rel="icon"', 1)
    head = re.sub(r'<link rel="(modulepreload|preload)" href="\./packages.*?>\n', "", head)
    data = {"@context": "https://schema.org", "@graph": [{
        "@type": "TechArticle", "@id": f"{SITE}guide.html#page", "url": f"{SITE}guide.html", "headline": TITLE, "name": TITLE, "description": ABOUT,
        "inLanguage": "en", "isPartOf": {"@id": f"{SITE}#site"}, "author": {"@id": f"{SITE}#author"}, "image": f"{SITE}card.png",
        "about": {"@id": f"{SITE}#software"}, "proficiencyLevel": "Beginner", "dependencies": "stratum-layout 0.2.2 or strtm 0.2.2",
        "encoding": {"@type": "MediaObject", "contentUrl": f"{SITE}guide.md", "encodingFormat": "text/markdown"},
        "hasPart": [{"@type": "HowToSection", "name": x["title"], "url": f"{SITE}guide.html#{x['id']}"} for x in r.RECIPES],
    }]}
    head = re.sub(r'<script type="application/ld\+json">.*?</script>', lambda _: f'<script type="application/ld+json">{json.dumps(data)}</script>', head, flags=re.S)
    head = head.replace("<script>try {", '<script>document.documentElement.className = "js"; document.documentElement.dataset.lang = "js";</script>\n<script>try {', 1)
    top = rest[rest.index("<svg"):rest.index("<main>")].replace(' aria-current="page"', "").replace('href="guide.html"', 'href="guide.html" aria-current="page"')
    foot = rest[rest.index("<footer>"):]

    groups = list(dict.fromkeys(x["group"] for x in r.RECIPES))
    menu = "".join(
        f'<li><span>{g}</span><ul>{"".join(f"""<li><a href="#{x["id"]}">{esc(x["name"])}</a></li>""" for x in r.RECIPES if x["group"] == g)}</ul></li>'
        for g in groups
    )
    python = "\n".join(
        f"""      <article class="snip"><h3 id="{x["id"]}">{esc(x["title"])}</h3><p>{esc(x["text"])}</p>
        <div class="shot">{"".join(f'<img class="{c}" src="guide/{x["id"]}-{t}.svg" alt="{esc(x["title"])}, laid out by Stratum" loading="lazy" {size(x["id"], t)}>' for c, t in (("still", "light"), ("drip", "blood")))}</div>
        {block(x["code"].replace("THEME", "blood"), "py", f"py-{x['id']}", x["title"])}</article>"""
        for x in r.PYTHON
    )
    jump = {x["id"]: x["name"] for x in r.RECIPES}
    options = [(a, b, c, d, e + (f' <a href="#{f}">{jump[f]}</a>' if f else "")) for a, b, c, d, e, f in r.OPTIONS]
    wrong = "".join(f"<dt>{esc(a)}</dt><dd>{esc(b)}</dd>" for a, b in r.MISTAKES)
    return f"""{head}</head>
<body id="top" class="log guide">
{top}<main>
  <div class="intro">
    <h1>Guide</h1>
    <p>pick what you are building. then change the code, and the graph follows. every example is real code that you can copy.</p>
    <p class="for-agents"><button type="button" class="key" id="for-agent">copy this guide for your AI agent</button><span class="tip" role="status"></span><a href="guide.md">or read it as plain text</a></p>
    <p id="problem" hidden></p>
  </div>

  <section class="band" id="examples" aria-label="Examples">
    <nav class="rail" id="recipes" aria-label="Examples"><ul>{menu}</ul></nav>
    <div class="body">
    <div id="lab" hidden>
      <div class="stage" id="lab-stage"><canvas aria-hidden="true"></canvas><div class="labels" role="group" aria-label="The graph of this example"></div><div class="notes" aria-hidden="true"></div></div>
      <div class="says-row"><p id="lab-status" aria-live="polite">starting the engine</p><button type="button" class="go" id="again" hidden><i class="icon loop"></i>play again</button></div>
      <pre id="lab-out" aria-label="What the code printed"></pre>
    </div>
{chr(10).join(recipe(x, i == 0) for i, x in enumerate(r.RECIPES))}
    </div>
  </section>

  <section class="band" id="python" aria-labelledby="h-python">
    <div class="rail"><h2 id="h-python">Only in Python</h2><p>Stratum for Python also reads graphs from other tools, and draws a picture without a browser.</p><p><code>pip install strtm</code></p><p>these run on your computer, not in this page. the pictures are what they wrote.</p></div>
    <div class="body uses">
{python}
      <article class="snip"><h3 id="export">to Mermaid and Graphviz</h3><p>for a README, or for a tool that reads DOT. they do their own layout.</p>
        {block(r.MERMAID, "py", "py-export", "Export to Mermaid and DOT")}</article>
    </div>
  </section>

  <section class="band" id="elsewhere" aria-labelledby="h-elsewhere">
    <div class="rail"><h2 id="h-elsewhere">Terminal, C and Blood</h2><p>one small program, and one library for every language that can call C: Rust, Go, Zig, Swift.</p></div>
    <div class="body uses">
      <article class="snip"><h3 id="terminal">a picture from the terminal</h3><p>JSON in, SVG out. good for scripts and CI. it takes flat graphs: no groups, ports or labels yet.</p>
        {block(r.TERMINAL, "sh", "sh-terminal", "Stratum in the terminal")}</article>
      <article class="snip"><h3 id="c">from C</h3><p>the same download has the library and its header. an edge is the index of its two boxes.</p>
        {block(r.C, "c", "c-c", "Stratum in C")}</article>
      <article class="snip"><h3 id="blood">from Blood</h3><p>the engine itself, as a package. how to call it is in the <a href="https://github.com/tanishq-kumar/stratum#4-blood-package-stratum_core">README</a>.</p>
        {block(r.BLOOD, "sh", "sh-blood", "Stratum in Blood")}</article>
    </div>
  </section>

  <section class="band" id="all-options" aria-labelledby="h-options">
    <div class="rail"><h2 id="h-options">Every option</h2><p>JavaScript and Python have the same options. only the spelling is different.</p></div>
    <div class="body uses">
      <h3>options</h3>
      {table(options, ("javascript", "python", "values", "default", "what it does"))}
      <h3>on a box</h3>
      {table(r.NODE, ("javascript", "python", "what it is"))}
      <h3>on a line</h3>
      {table(r.EDGE, ("javascript", "python", "what it is"))}
      <h3>what you get back</h3>
      {table(r.RESULT, ("javascript", "python", "what it is"))}
    </div>
  </section>

  <section class="band" id="stuck" aria-labelledby="h-stuck">
    <div class="rail"><h2 id="h-stuck">When it goes wrong</h2><p>something else? <a href="https://github.com/tanishq-kumar/stratum/issues">tell me on github</a>.</p></div>
    <div class="body uses"><dl>{wrong}</dl></div>
  </section>
</main>
{foot}"""


def size(name, theme):
    w, h = re.search(r'width="([\d.]+)" height="([\d.]+)"', (ROOT / f"guide/{name}-{theme}.svg").read_text()).groups()
    return f'width="{float(w):.0f}" height="{float(h):.0f}"'


def text():
    def rows(items, head):
        cell = lambda c: c.replace("|", "\\|")
        return "\n".join(["| " + " | ".join(head) + " |", "|" + " --- |" * len(head), *("| " + " | ".join(map(cell, x)) + " |" for x in items)])

    examples = "\n\n".join(
        f"### {x['title']}\n\nLive: {SITE}guide.html#{x['id']}\n\n{x['text']}\n\n```js\n{x['js']}\n```\n\n```python\n{x['py']}\n```" for x in r.RECIPES
    )
    python = "\n\n".join(f"### {x['title']}\n\n{x['text']}\n\n```python\n{x['code'].replace('THEME', 'blood')}\n```" for x in r.PYTHON)
    return f"""# Stratum guide

Stratum is a layered (Sugiyama) graph layout engine. It takes boxes with sizes and the lines between them, and returns positions, line routes and label places. It does not draw. Version 0.2.2, MIT license.

- JavaScript and TypeScript: `npm install stratum-layout`
- Python 3.11 or newer: `pip install strtm`, then `import stratum`

Every example below was run with version 0.2.2. The JavaScript and Python versions give the same positions.

## Pick a function

| You have | JavaScript | Python |
| --- | --- | --- |
| boxes and lines, no groups | `layout()` | `stratum.layout()` |
| boxes inside groups | `layoutCompound()` | `stratum.layout_compound()` |
| React Flow nodes and edges | `reactFlow()` | `stratum.react_flow()` |
| an Obsidian .canvas file | `jsonCanvas()` | `stratum.json_canvas()` |
| thousands of boxes, as arrays of numbers | `layoutBuffers()` | `stratum.layout_buffers()` |
| a NetworkX, DOT, PyTorch FX or ONNX graph | - | `from_networkx()`, `dot_layout()`, `from_pytorch_fx()`, `from_onnx()` |
| a graph without a direction | not supported, use another library | not supported |

## Rules

- In JavaScript, call `await initStratum()` once, before the first layout. After that every call is synchronous.
- Give every box a `width` and `height` in pixels, as large as you draw it. Leave out the size of a group: it grows to fit.
- `x` and `y` are the top left corner. `layout()` and `layoutCompound()` return absolute positions, `reactFlow()` returns positions relative to the parent.
- After an edit, pass the last result as `previous`, so boxes that share a layer keep their order. It is ignored in graphs with groups, like `layerConstraint`.
- Do not guess options. These are all of them that most apps need.

## Options

{rows([x[:5] for x in r.OPTIONS], ("JavaScript", "Python", "Values", "Default", "What it does"))}

On a box:

{rows(r.NODE, ("JavaScript", "Python", "What it is"))}

On a line:

{rows(r.EDGE, ("JavaScript", "Python", "What it is"))}

What you get back:

{rows(r.RESULT, ("JavaScript", "Python", "What it is"))}

In Python, `react_flow()` and `json_canvas()` keep the field names of React Flow and JSON Canvas.

## Examples

{examples}

## Only in Python

{python}

### to Mermaid and Graphviz

```python
{r.MERMAID}
```

## Terminal, C and Blood

The terminal program takes flat graphs: no groups, ports or labels yet.

```bash
{r.TERMINAL}
```

```c
{r.C}
```

```bash
{r.BLOOD}
```

## When it goes wrong

{chr(10).join(f"- {a}: {b}" for a, b in r.MISTAKES)}

## More

- [React Flow, with ports, drawn routes and labels](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/docs/react-flow.md)
- [TypeScript types](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/packages/js/src/index.d.ts)
- [README](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/README.md)
"""


(ROOT / "guide.html").write_text(page())
(ROOT / "guide.md").write_text(text())
print("guide.html and guide.md written")
