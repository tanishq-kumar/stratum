"""The marks in the code of the lessons: see lessons.py."""
import itertools
import re

MARK = re.compile(r"«([+&]?)(\w+):(.*?)»", re.S)


def keys(code):
    """How many values each key has."""
    found = {}
    for kind, key, body in MARK.findall(code or ""):
        found[key] = max(found.get(key, 2), 2 if kind else body.count("|") + 1)
    return found


def expand(code, state=None):
    """The plain code, with the values that `state` picks: { key: index }."""
    state = state or {}

    def one(m):
        kind, key, body = m.groups()
        at = state.get(key, 0)
        if not kind:
            values = body.split("|")
            return values[min(at, len(values) - 1)]
        return (body.split(":", 1)[1] if kind == "+" else body) if at else ""

    return MARK.sub(one, code)


def states(code):
    """Every combination of values, as { key: index }."""
    k = keys(code)
    return [dict(zip(k, v)) for v in itertools.product(*(range(n) for n in k.values()))]


def name(state, code):
    return ",".join(f"{k}={state.get(k, 0)}" for k in sorted(keys(code)))
