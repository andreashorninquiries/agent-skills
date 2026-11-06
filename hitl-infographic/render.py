#!/usr/bin/env python3
"""Human in the Loop infographics: compose, render, verify.

One JSON spec (or an array = carousel) -> crisp PNG @2x, vector PDF, proof sheet, QA verdict.

  render.py spec.json [-o OUTDIR]

Exit code is non-zero when any page fails QA. Do not hand over a failing infographic.
"""

import argparse
import base64
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

SKILL = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUT = os.path.expanduser("~/OS/human-in-the-loop/hitl-brand-assets/infographics")
MONO_TTF = os.path.expanduser("~/Library/Fonts/IBMPlexMono-Medium.ttf")

FORMATS = {
    "portrait": (1080, 1350),   # LinkedIn / Instagram feed, 4:5 (default)
    "square": (1080, 1080),
    "story": (1080, 1920),      # 9:16
    "landscape": (1920, 1080),  # slide, X, newsletter body
}
SCALE = 2  # every raster is rendered and delivered at 2x: sharp on retina and after LinkedIn recompression

LIGHT = dict(bg="#ffffff", alt="#f7f9fc", ink="#111111", soft="#525252", muted="#6f6f6f",
             line="#dde1e6", blue="#0f62fe", tint="#edf5ff", rest="#a8a8a8", card="#ffffff")
DARK = dict(bg="#161616", alt="#1e1e1e", ink="#f2efe9", soft="#8a9099", muted="#78808c",
            line="rgba(242,239,233,0.14)", blue="#4589ff", tint="#1c2433", rest="#525252",
            card="transparent")

LIGHT["gridc"] = "rgba(17,17,17,.045)"
DARK["gridc"] = "rgba(242,239,233,.05)"


def token_css():
    def block(sel, c):
        return "%s{%s}" % (sel, ";".join("--c-%s:%s" % kv for kv in c.items()))
    return block(".page", LIGHT) + block(".page.dark", DARK)


LOOP = ("M40 50 C40 26 70 26 100 50 C130 74 160 74 160 50 "
        "C160 26 130 26 100 50 C70 74 40 74 40 50")

# Type floors at the 1080 base, enforced after auto-fit. A phone feed shows the canvas at
# ~36% (390px wide), so 22px body lands at ~8pt: the smallest that still reads.
FLOOR = {"serif": 30, "sans": 22, "mono": 15}
K_MIN = 0.78  # auto-fit never shrinks type below 78% of the design size


# ---------------------------------------------------------------- helpers

def esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def font_face_css():
    faces = [("IBM Plex Sans", w, "ibm-plex-sans-%d" % w) for w in (300, 400, 500, 600, 700)]
    faces += [("IBM Plex Serif", w, "ibm-plex-serif-%d" % w) for w in (400, 500)]
    faces += [("IBM Plex Mono", w, "ibm-plex-mono-%d" % w) for w in (400, 500)]
    out = []
    for family, weight, stem in faces:
        b64 = base64.b64encode(open(os.path.join(SKILL, "fonts", stem + ".woff2"), "rb").read()).decode()
        out.append("@font-face{font-family:'%s';font-style:normal;font-weight:%d;font-display:block;"
                   "src:url(data:font/woff2;base64,%s) format('woff2')}" % (family, weight, b64))
    return "".join(out)


def mark(w, h, stroke):
    return ('<svg width="%d" height="%d" viewBox="0 0 200 100" fill="none">'
            '<path d="%s" stroke="currentColor" stroke-width="%s" stroke-linecap="round"/></svg>'
            % (w, h, LOOP, stroke))


def headline(text, highlight=None):
    """Serif headline with the blue period. Optional highlight = one blue phrase."""
    t = text.rstrip()
    end = ""
    if t and t[-1] in ".?:":
        end, t = t[-1], t[:-1]
    t = esc(t)
    if highlight and esc(highlight) in t:
        t = t.replace(esc(highlight), "<em>%s</em>" % esc(highlight), 1)
    if end == ".":
        return t + '<span class="dot">.</span>'
    return t + esc(end)


def lbl(s):
    return '<div class="label">%s</div>' % esc(s) if s else ""


# ---------------------------------------------------------------- blocks

def b_stats(b):
    items = b["items"]
    hi = b.get("highlight", 0)
    cells = []
    for i, it in enumerate(items):
        cells.append(
            '<div class="stat%s"><div class="stat-v">%s</div><div class="stat-l">%s</div>%s</div>'
            % (" hi" if i == hi else "", esc(it["value"]), esc(it["label"]),
               '<div class="stat-n">%s</div>' % esc(it["note"]) if it.get("note") else ""))
    return '<div class="stats n%d">%s</div>' % (len(items), "".join(cells))


def b_steps(b):
    rows = []
    for i, it in enumerate(b["items"]):
        rows.append('<div class="step"><div class="step-n">%02d</div><div class="step-b">'
                    '<div class="step-t">%s</div>%s</div></div>'
                    % (i + 1, esc(it["title"]),
                       '<div class="step-x">%s</div>' % esc(it["text"]) if it.get("text") else ""))
    return '<div class="steps">%s</div>' % "".join(rows)


def b_grid(b):
    items = b["items"]
    cols = b.get("cols", 2 if len(items) in (2, 4) else 3 if len(items) in (3, 6) else 2)
    hi = b.get("highlight")
    cards = []
    for i, it in enumerate(items):
        cards.append('<div class="card%s">%s<div class="card-t">%s</div>%s</div>'
                     % (" hi" if i == hi else "",
                        '<div class="card-k">%s</div>' % esc(it["kicker"]) if it.get("kicker") else "",
                        esc(it["title"]),
                        '<div class="card-x">%s</div>' % esc(it["text"]) if it.get("text") else ""))
    return '<div class="grid" style="grid-template-columns:repeat(%d,1fr)">%s</div>' % (cols, "".join(cards))


def b_compare(b):
    def side(s, win):
        li = "".join('<li>%s</li>' % esc(x) for x in s.get("items", []))
        return ('<div class="cmp%s"><div class="card-k">%s</div><div class="card-t">%s</div><ul>%s</ul></div>'
                % (" hi" if win else "", esc(s.get("kicker", "")), esc(s["title"]), li))
    win = b.get("winner", "right")
    out = '<div class="compare">%s%s</div>' % (side(b["left"], win == "left"), side(b["right"], win == "right"))
    if b.get("verdict"):
        out += '<div class="verdict">%s</div>' % esc(b["verdict"])
    return out


def b_bars(b):
    items = b["items"]
    mx = max(float(it["value"]) for it in items) or 1.0
    hi = b.get("highlight", max(range(len(items)), key=lambda i: float(items[i]["value"])))
    rows = []
    for i, it in enumerate(items):
        pct = max(0.0, float(it["value"]) / mx * 100)  # bars always start at zero
        rows.append('<div class="bar%s"><div class="bar-l">%s</div><div class="bar-track">'
                    '<div class="bar-f" style="width:%.2f%%"></div><div class="bar-v">%s</div></div></div>'
                    % (" hi" if i == hi else "", esc(it["label"]), pct, esc(it.get("display", it["value"]))))
    return '<div class="bars">%s</div>' % "".join(rows)


def b_timeline(b):
    items = b["items"]
    hi = b.get("highlight", len(items) - 1)
    st = []
    for i, it in enumerate(items):
        st.append('<div class="stn%s"><div class="stn-w">%s</div><div class="stn-d"></div>'
                  '<div class="stn-t">%s</div>%s</div>'
                  % (" hi" if i == hi else "", esc(it["when"]), esc(it["title"]),
                     '<div class="stn-x">%s</div>' % esc(it["text"]) if it.get("text") else ""))
    return ('<div class="timeline" style="grid-template-columns:repeat(%d,1fr)">'
            '<div class="route"></div>%s</div>' % (len(items), "".join(st)))


def b_layers(b):
    items = b["items"]
    pyramid = b.get("shape", "stack") == "pyramid"
    hi = b.get("highlight", 0)
    n = len(items)
    rows = []
    for i, it in enumerate(items):
        w = (52 + 48 * i / max(1, n - 1)) if pyramid else 100
        rows.append('<div class="layer%s" style="width:%.1f%%"><div class="layer-t">%s</div>%s</div>'
                    % (" hi" if i == hi else "", w, esc(it["title"]),
                       '<div class="layer-x">%s</div>' % esc(it["text"]) if it.get("text") else ""))
    return '<div class="layers%s">%s</div>' % (" pyr" if pyramid else "", "".join(rows))


def b_matrix(b):
    q = b["quadrants"]  # order: top-left, top-right, bottom-left, bottom-right
    hi = b.get("highlight", 1)
    cells = "".join('<div class="quad%s"><div class="card-t">%s</div>%s</div>'
                    % (" hi" if i == hi else "", esc(c["title"]),
                       '<div class="card-x">%s</div>' % esc(c["text"]) if c.get("text") else "")
                    for i, c in enumerate(q))
    return ('<div class="matrix"><div class="ax-y">%s</div><div class="quads">%s</div>'
            '<div class="ax-x">%s</div></div>' % (esc(b.get("y", "")), cells, esc(b.get("x", ""))))


def b_checklist(b):
    tick = ('<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none"><path d="M5 12.5l4.5 4.5L19 7.5" '
            'stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/></svg>')
    rows = "".join('<div class="chk"><div class="chk-b">%s</div><div><div class="chk-t">%s</div>%s</div></div>'
                   % (tick, esc(it["title"] if isinstance(it, dict) else it),
                      '<div class="chk-x">%s</div>' % esc(it["text"]) if isinstance(it, dict) and it.get("text") else "")
                   for it in b["items"])
    return '<div class="checklist">%s</div>' % rows


def b_callout(b):
    return ('<div class="callout">%s<div class="callout-x">%s</div></div>'
            % ('<div class="callout-k">%s</div>' % esc(b["kicker"]) if b.get("kicker") else "", esc(b["text"])))


def b_quote(b):
    return ('<figure class="quote"><blockquote>%s</blockquote>%s</figure>'
            % (esc(b["text"]), '<figcaption>%s</figcaption>' % esc(b["by"]) if b.get("by") else ""))


def b_split(b):
    # proportional rows (where the time/money goes): each row = kicker + note + segments sized by share
    rows = []
    for r in b["rows"]:
        tot = float(sum(s["share"] for s in r["segments"])) or 1.0
        segs = "".join('<div class="seg%s" style="flex:0 0 %.2f%%"><span>%s</span></div>'
                       % (" hi" if s.get("hi") else "", float(s["share"]) / tot * 100, esc(s["label"]))
                       for s in r["segments"])
        rows.append('<div class="split-r%s"><div class="split-h"><div class="split-k">%s</div>%s</div>'
                    '<div class="split-t">%s</div></div>'
                    % (" hi" if r.get("hi") else "", esc(r["kicker"]),
                       '<div class="split-n">%s</div>' % esc(r["note"]) if r.get("note") else "", segs))
    out = '<div class="split">%s</div>' % "".join(rows)
    if b.get("verdict"):
        out += '<div class="verdict">%s</div>' % esc(b["verdict"])
    return out


def b_svg(b):
    # hand-drawn pictogram: raw SVG authored at the 904px content width (1:1), colours via var(--c-*)
    return '<div class="svgblk">%s</div>' % b["svg"]


BLOCKS = dict(svg=b_svg, stats=b_stats, steps=b_steps, grid=b_grid, compare=b_compare, bars=b_bars,
              timeline=b_timeline, layers=b_layers, matrix=b_matrix, checklist=b_checklist,
              callout=b_callout, quote=b_quote, split=b_split)


# ---------------------------------------------------------------- page

CSS = """
%(tokens)s
*{margin:0;padding:0;box-sizing:border-box}
@page{size:%(W)dpx %(H)dpx;margin:0}
html,body{background:#fff}
body{font-family:'IBM Plex Sans',sans-serif;color:var(--c-ink);-webkit-font-smoothing:antialiased;
     text-rendering:geometricPrecision}
.page{color:var(--c-ink);position:relative;width:%(W)dpx;height:%(H)dpx;overflow:hidden;background:var(--c-bg);
      padding:calc(%(u)s*84px) calc(%(u)s*88px) calc(%(u)s*64px);display:flex;flex-direction:column;
      page-break-after:always;break-after:page;--k:1}
.page.grid-bg::before{content:"";position:absolute;inset:0;pointer-events:none;
  background-image:linear-gradient(var(--c-gridc) 1px,transparent 1px),linear-gradient(90deg,var(--c-gridc) 1px,transparent 1px);
  background-size:58px 58px;-webkit-mask-image:radial-gradient(ellipse 80%% 45%% at 50%% 0%%,#000 30%%,transparent 100%%)}
.page>*{position:relative}
.fs{font-size:calc(var(--k)*%(u)s*var(--s))}
.eyebrow{font-family:'IBM Plex Mono',monospace;font-weight:500;--s:21px;letter-spacing:.16em;text-transform:uppercase;
         color:var(--c-muted);margin-bottom:calc(var(--k)*%(u)s*26px)}
h1{font-family:'IBM Plex Serif',serif;font-weight:500;--s:74px;line-height:1.08;letter-spacing:normal;
   text-wrap:balance;max-width:%(h1max)s}
h1 em{font-style:normal;color:var(--c-blue)}
.dot{color:var(--c-blue)}
.lead{font-weight:300;--s:31px;line-height:1.45;color:var(--c-soft);margin-top:calc(var(--k)*%(u)s*24px);max-width:%(leadmax)s;text-wrap:pretty}
.body{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:var(--justify,center);
      gap:calc(var(--k)*%(u)s*44px);padding-top:calc(var(--k)*%(u)s*52px);padding-bottom:calc(var(--k)*%(u)s*36px)}
.blk{display:flex;flex-direction:column}
.svgblk svg{display:block;width:100%%;height:auto}
.label{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*18px);letter-spacing:.14em;
       text-transform:uppercase;color:var(--c-muted);margin-bottom:calc(var(--k)*%(u)s*18px)}
.source{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*16px);letter-spacing:.06em;
        color:var(--c-muted);line-height:1.5;padding-bottom:calc(%(u)s*18px)}
.foot{display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--c-line);
      padding-top:calc(%(u)s*26px)}
.lockup{display:flex;align-items:center;gap:calc(%(u)s*14px);color:var(--c-blue)}
.wm{display:flex;flex-direction:column;line-height:1}
.wm-main{font-weight:700;font-size:calc(%(u)s*21px);letter-spacing:.045em;color:var(--c-ink);white-space:nowrap}
.wm-main em{font-style:normal;color:var(--c-blue)}
.wm-sub{display:flex;align-items:center;gap:calc(%(u)s*9px);font-size:calc(%(u)s*12.5px);letter-spacing:.3em;
        text-transform:uppercase;color:var(--c-muted);margin-top:calc(%(u)s*7px);white-space:nowrap}
.wm-sub i{display:block;height:1px;width:calc(%(u)s*28px);background:var(--c-blue)}
.foot-r{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(%(u)s*18px);letter-spacing:.14em;
        text-transform:uppercase;color:var(--c-muted);display:flex;gap:calc(%(u)s*28px)}

/* stats */
.stats{display:grid;gap:0;border-top:1px solid var(--c-line);border-bottom:1px solid var(--c-line)}
.stats.n2{grid-template-columns:repeat(2,1fr)}.stats.n3{grid-template-columns:repeat(3,1fr)}
.stats.n4{grid-template-columns:repeat(4,1fr)}.stats.n1{grid-template-columns:1fr}
.stat{padding:calc(var(--k)*%(u)s*34px) calc(var(--k)*%(u)s*28px) calc(var(--k)*%(u)s*34px) 0}
.stat+.stat{border-left:1px solid var(--c-line);padding-left:calc(var(--k)*%(u)s*28px)}
.stat-v{font-family:'IBM Plex Serif',serif;font-weight:400;font-size:calc(var(--k)*%(u)s*var(--sv,92px));line-height:1;
        letter-spacing:normal;white-space:nowrap}
.stats.n1 .stat-v{--sv:180px}.stats.n4 .stat-v{--sv:70px}
.stat.hi .stat-v{color:var(--c-blue)}
.stat-l{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*17px);letter-spacing:.12em;
        text-transform:uppercase;color:var(--c-muted);margin-top:calc(var(--k)*%(u)s*18px);line-height:1.4}
.stat-n{font-weight:400;font-size:calc(var(--k)*%(u)s*23px);line-height:1.45;color:var(--c-soft);margin-top:calc(var(--k)*%(u)s*12px)}

/* steps */
.steps{display:flex;flex-direction:column;border-top:1px solid var(--c-line)}
.step{display:grid;grid-template-columns:calc(var(--k)*%(u)s*88px) 1fr;align-items:baseline;
      padding:calc(var(--k)*%(u)s*24px) 0;border-bottom:1px solid var(--c-line)}
.step-n{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*20px);letter-spacing:.1em;color:var(--c-muted)}
.step-t{font-family:'IBM Plex Serif',serif;font-weight:400;font-size:calc(var(--k)*%(u)s*36px);line-height:1.2;letter-spacing:normal}
.step-x{font-weight:400;font-size:calc(var(--k)*%(u)s*24px);line-height:1.45;color:var(--c-soft);margin-top:calc(var(--k)*%(u)s*8px)}

/* cards: grid, compare, matrix */
.grid{display:grid;gap:calc(var(--k)*%(u)s*20px)}
.card,.cmp,.quad{border:1px solid var(--c-line);border-radius:12px;background:var(--c-card);display:flex;flex-direction:column;
      padding:calc(var(--k)*%(u)s*34px) calc(var(--k)*%(u)s*34px)}
.card.hi,.cmp.hi,.quad.hi{border-color:var(--c-blue);background:var(--c-tint)}
.card-k{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*16px);letter-spacing:.14em;
        text-transform:uppercase;color:var(--c-muted);margin-bottom:calc(var(--k)*%(u)s*14px)}
.card-t{font-family:'IBM Plex Serif',serif;font-weight:400;font-size:calc(var(--k)*%(u)s*34px);line-height:1.2;letter-spacing:normal}
.card-x{font-weight:400;font-size:calc(var(--k)*%(u)s*23px);line-height:1.45;color:var(--c-soft);margin-top:calc(var(--k)*%(u)s*12px)}
.compare{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--k)*%(u)s*20px)}
.cmp ul{list-style:none;margin-top:calc(var(--k)*%(u)s*18px);display:flex;flex-direction:column;gap:calc(var(--k)*%(u)s*12px)}
.cmp li{font-size:calc(var(--k)*%(u)s*23px);line-height:1.4;color:var(--c-soft);padding-left:calc(var(--k)*%(u)s*24px);position:relative}
.cmp li::before{content:"";position:absolute;left:0;top:.55em;width:calc(var(--k)*%(u)s*9px);height:calc(var(--k)*%(u)s*9px);background:var(--c-rest)}
.cmp.hi li{color:var(--c-ink)}.cmp.hi li::before{background:var(--c-blue)}
.verdict{margin-top:calc(var(--k)*%(u)s*22px);font-family:'IBM Plex Serif',serif;font-size:calc(var(--k)*%(u)s*32px);line-height:1.3}
.matrix{display:grid;grid-template-columns:calc(var(--k)*%(u)s*34px) 1fr;grid-template-rows:1fr auto;gap:calc(var(--k)*%(u)s*14px)}
.quads{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:calc(var(--k)*%(u)s*14px)}
.ax-y,.ax-x{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*16px);letter-spacing:.14em;
            text-transform:uppercase;color:var(--c-muted)}
.ax-y{writing-mode:vertical-rl;transform:rotate(180deg);text-align:center}
.ax-x{grid-column:2;text-align:center}

/* bars */
.split{display:flex;flex-direction:column;gap:calc(var(--k)*%(u)s*40px)}
.split-h{display:flex;justify-content:space-between;align-items:baseline;gap:calc(var(--k)*%(u)s*24px);
  border-bottom:1px solid var(--c-line);padding-bottom:calc(var(--k)*%(u)s*10px);margin-bottom:calc(var(--k)*%(u)s*16px)}
.split-k{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*18px);letter-spacing:.14em;text-transform:uppercase;color:var(--c-ink)}
.split-r.hi .split-k{color:var(--c-blue)}
.split-n{font-family:'IBM Plex Mono',monospace;font-size:calc(var(--k)*%(u)s*17px);color:var(--c-muted)}
.split-t{display:flex;gap:calc(var(--k)*%(u)s*10px)}
.seg{height:calc(var(--k)*%(u)s*84px);border:1px solid var(--c-line);border-radius:2px;background:#f4f4f4;
  display:flex;align-items:center;justify-content:center;overflow:hidden;min-width:0}
.seg span{font-weight:500;font-size:calc(var(--k)*%(u)s*24px);color:var(--c-soft);white-space:nowrap}
.seg.hi{background:var(--c-blue);border-color:var(--c-blue)}
.seg.hi span{color:#fff}
.bars{display:flex;flex-direction:column;gap:calc(var(--k)*%(u)s*22px)}
.bar{display:grid;grid-template-columns:32%% 1fr;align-items:center;gap:calc(var(--k)*%(u)s*24px)}
.bar-l{font-size:calc(var(--k)*%(u)s*24px);line-height:1.3;color:var(--c-soft)}
.bar.hi .bar-l{color:var(--c-ink);font-weight:500}
.bar-track{display:flex;align-items:center;gap:calc(var(--k)*%(u)s*16px)}
.bar-f{height:calc(var(--k)*%(u)s*38px);background:var(--c-rest);border-radius:2px;min-width:2px}
.bar.hi .bar-f{background:var(--c-blue)}
.bar-v{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*22px);color:var(--c-muted);white-space:nowrap}
.bar.hi .bar-v{color:var(--c-ink)}

/* timeline = route chart */
.timeline{display:grid;position:relative;column-gap:calc(var(--k)*%(u)s*18px)}
.route{position:absolute;left:0;right:0;top:calc(var(--k)*%(u)s*58px);height:2.5px;background:var(--c-line)}
.stn{display:flex;flex-direction:column;position:relative}
.stn-w{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*17px);letter-spacing:.12em;
       text-transform:uppercase;color:var(--c-muted);height:calc(var(--k)*%(u)s*40px)}
.stn-d{width:calc(var(--k)*%(u)s*20px);height:calc(var(--k)*%(u)s*20px);border-radius:50%%;background:var(--c-bg);
       border:2.5px solid var(--c-ink);margin:calc(var(--k)*%(u)s*8px) 0 calc(var(--k)*%(u)s*22px)}
.stn.hi .stn-d{background:var(--c-blue);border-color:var(--c-blue)}
.stn-t{font-family:'IBM Plex Serif',serif;font-size:calc(var(--k)*%(u)s*30px);line-height:1.2}
.stn-x{font-size:calc(var(--k)*%(u)s*22px);line-height:1.45;color:var(--c-soft);margin-top:calc(var(--k)*%(u)s*8px)}

/* layers */
.layers{display:flex;flex-direction:column;gap:calc(var(--k)*%(u)s*10px)}
.layers.pyr{align-items:center}
.layer{border:1px solid var(--c-line);border-radius:2px;padding:calc(var(--k)*%(u)s*22px) calc(var(--k)*%(u)s*30px);
       display:flex;align-items:baseline;justify-content:space-between;gap:calc(var(--k)*%(u)s*24px);background:var(--c-card)}
.layers.pyr .layer{flex-direction:column;align-items:center;text-align:center;gap:calc(var(--k)*%(u)s*6px)}
.layer.hi{border-color:var(--c-blue);background:var(--c-tint)}
.layer-t{font-family:'IBM Plex Serif',serif;font-size:calc(var(--k)*%(u)s*32px);line-height:1.2;white-space:nowrap}
.layer-x{font-size:calc(var(--k)*%(u)s*22px);line-height:1.4;color:var(--c-soft);text-align:right}
.layers.pyr .layer-x{text-align:center}

/* checklist */
.checklist{display:flex;flex-direction:column;gap:calc(var(--k)*%(u)s*24px)}
.chk{display:grid;grid-template-columns:calc(var(--k)*%(u)s*40px) 1fr;gap:calc(var(--k)*%(u)s*22px);align-items:start}
.chk-b{width:calc(var(--k)*%(u)s*40px);height:calc(var(--k)*%(u)s*40px);border:1.5px solid var(--c-ink);border-radius:2px;
       color:var(--c-blue);padding:calc(var(--k)*%(u)s*5px)}
.chk-t{font-size:calc(var(--k)*%(u)s*28px);line-height:1.35;font-weight:500;padding-top:calc(var(--k)*%(u)s*2px)}
.chk-x{font-size:calc(var(--k)*%(u)s*23px);line-height:1.45;color:var(--c-soft);margin-top:calc(var(--k)*%(u)s*4px)}

/* callout + quote */
.callout{background:var(--c-tint);border:1px solid var(--c-blue);border-radius:12px;padding:calc(var(--k)*%(u)s*30px) calc(var(--k)*%(u)s*34px)}
.callout-k{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*17px);letter-spacing:.14em;
           text-transform:uppercase;color:var(--c-blue);margin-bottom:calc(var(--k)*%(u)s*12px)}
.callout-x{font-size:calc(var(--k)*%(u)s*27px);line-height:1.45;color:var(--c-ink)}
.quote{border-left:3px solid var(--c-blue);padding-left:calc(var(--k)*%(u)s*34px)}
.quote blockquote{font-family:'IBM Plex Serif',serif;font-size:calc(var(--k)*%(u)s*42px);line-height:1.3;letter-spacing:normal}
.quote figcaption{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:calc(var(--k)*%(u)s*17px);letter-spacing:.14em;
                  text-transform:uppercase;color:var(--c-muted);margin-top:calc(var(--k)*%(u)s*22px)}

#fit-flag{position:absolute;top:0;right:0;width:12px;height:12px;background:#ff00ff;display:none}
"""

FIT_JS = r"""
(async function(){
  await document.fonts.ready;
  const qa = {pages: []};
  const KMIN = %(kmin)s;
  for (const page of document.querySelectorAll('.page')) {
    const body = page.querySelector('.body');
    const fits = () => body.scrollHeight <= body.clientHeight + 1 &&
                       page.scrollWidth <= page.clientWidth + 1 &&
                       [...page.querySelectorAll('.stat-v,.layer-t,.wm-main')].every(e => e.scrollWidth <= e.clientWidth + 1);
    let k = 1;
    page.style.setProperty('--k', k);
    while (!fits() && k > KMIN) { k = Math.round((k - 0.02) * 100) / 100; page.style.setProperty('--k', k); }
    const r = {k: k, fits: fits(), minpx: {serif: 999, sans: 999, mono: 999}, outside: [], clipped: [], orphan: false};
    if (!r.fits) page.querySelector('#fit-flag').style.display = 'block';
    const used = [...body.children].reduce((a, c) => a + c.getBoundingClientRect().height, 0);
    r.fill = body.children.length ? Math.round(used / body.clientHeight * 100) / 100 : null;
    const pr = page.getBoundingClientRect();
    const u = %(u)s;
    for (const el of page.querySelectorAll('*')) {
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (!own || el.closest('.foot')) continue;
      const cs = getComputedStyle(el);
      const fam = cs.fontFamily.includes('Serif') ? 'serif' : cs.fontFamily.includes('Mono') ? 'mono' : 'sans';
      const px = parseFloat(cs.fontSize) / u;
      if (px < r.minpx[fam]) r.minpx[fam] = Math.round(px * 10) / 10;
      const b = el.getBoundingClientRect();
      if (b.width && (b.left < pr.left - 1 || b.right > pr.right + 1 || b.top < pr.top - 1 || b.bottom > pr.bottom + 1))
        r.outside.push(el.textContent.trim().slice(0, 40));
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible') r.clipped.push(el.textContent.trim().slice(0, 40));
    }
    // headline orphan: one short word alone on the last line
    const h1 = page.querySelector('h1');
    if (h1) {
      const rng = document.createRange(); rng.selectNodeContents(h1);
      const rects = [...rng.getClientRects()];
      const tops = [...new Set(rects.map(x => Math.round(x.top)))];
      r.h1_lines = tops.length;
      if (tops.length > 1) {
        const last = Math.max(...tops);
        const w = rects.filter(x => Math.round(x.top) === last).reduce((a, x) => a + x.width, 0);
        r.orphan = w < h1.getBoundingClientRect().width * 0.18;
      }
    }
    r.fonts = ['IBM Plex Serif','IBM Plex Sans','IBM Plex Mono'].every(f => document.fonts.check('20px "' + f + '"'));
    qa.pages.push(r);
  }
  const pre = document.createElement('pre'); pre.id = 'qa'; pre.style.display = 'none';
  pre.textContent = JSON.stringify(qa); document.body.appendChild(pre);
  document.body.setAttribute('data-ready', '1');
})();
"""


def page_html(spec, idx, total):
    body = []
    for b in spec.get("blocks", []):
        fn = BLOCKS.get(b.get("type"))
        if not fn:
            raise SystemExit("unknown block type %r (known: %s)" % (b.get("type"), ", ".join(BLOCKS)))
        body.append('<div class="blk">%s%s</div>' % (lbl(b.get("label")), fn(b)))
    right = []
    if total > 1:
        right.append("%02d / %02d" % (idx + 1, total))
    right.append(esc(spec.get("url", "hitl.es")))
    src = ('<div class="source">%s</div>' % esc(spec["source"])) if spec.get("source") else ""
    return ('<section class="page%s" style="--justify:%s">'
            '%s<h1 class="fs">%s</h1>%s'
            '<div class="body">%s</div>%s'
            '<div class="foot"><div class="lockup">%s<div class="wm"><div class="wm-main">HUMAN IN THE <em>LOOP</em></div>'
            '<div class="wm-sub"><i></i>%s</div></div></div><div class="foot-r">%s</div></div>'
            '<div id="fit-flag"></div></section>'
            % ((" grid-bg" if spec.get("grid") else "") + (" dark" if spec.get("surface") == "dark" else ""), spec.get("align", "center"),
               '<div class="eyebrow fs">%s</div>' % esc(spec["eyebrow"]) if spec.get("eyebrow") else "",
               headline(spec["title"], spec.get("highlight")),
               '<p class="lead fs">%s</p>' % esc(spec["lead"]) if spec.get("lead") else "",
               "".join(body), src,
               mark(44, 22, 11), esc(spec.get("qualifier", "By Andreas Horn")),
               "".join("<span>%s</span>" % r for r in right)))


def build_html(pages):
    """All pages share one format; surface is per page (dark cover, light body is the canon)."""
    first = pages[0]
    W, H = FORMATS[first.get("format", "portrait")]
    u = "%.4f" % (min(W, H) / 1080)
    css = CSS % dict(tokens=token_css(), W=W, H=H, u=u,
                     h1max="18ch" if W > H else "17ch", leadmax="48ch" if W > H else "40ch")
    return ("<!doctype html><html><head><meta charset='utf-8'><style>%s%s</style></head><body>%s"
            "<script>%s</script></body></html>"
            % (font_face_css(), css,
               "".join(page_html(p, i, len(pages)) for i, p in enumerate(pages)),
               FIT_JS % dict(kmin=K_MIN, u=u)))


# ---------------------------------------------------------------- render

def render(pages, outdir, slug):
    from playwright.sync_api import sync_playwright
    W, H = FORMATS[pages[0].get("format", "portrait")]
    html = build_html(pages)
    pngs = []
    pdf = os.path.join(outdir, slug + ".pdf")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        pg = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=SCALE)
        pg.set_content(html, wait_until="load")
        # auto-fit + measurement script writes its verdict into the DOM
        pg.wait_for_selector("body[data-ready='1']", state="attached", timeout=30000)
        qa = json.loads(pg.inner_text("#qa"))
        for i, sec in enumerate(pg.query_selector_all("section.page")):
            name = slug + ("-%02d" % (i + 1) if len(pages) > 1 else "") + ".png"
            out = os.path.join(outdir, name)
            sec.screenshot(path=out, animations="disabled")
            pngs.append(out)
        # vector PDF of all pages: sharpest output for LinkedIn document posts and print
        pg.pdf(path=pdf, width="%dpx" % W, height="%dpx" % H, print_background=True,
               margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
        browser.close()
    return pngs, pdf, qa, html


# ---------------------------------------------------------------- verify

DASHES = "—–"


def all_text(spec):
    out = []

    def walk(x):
        if isinstance(x, str):
            out.append(x)
        elif isinstance(x, dict):
            for k, v in x.items():
                if k == "svg":  # pictogram: only its <text> nodes are copy
                    out.extend(re.findall(r"<text[^>]*>([^<]+)</text>", v))
                elif k not in ("type", "format", "surface", "align", "slug", "shape", "winner", "url"):
                    walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(spec)
    return out


def nwords(s):
    return len([w for w in re.split(r"\s+", s.strip()) if w])


def ocr(path):
    exe = os.path.join(SKILL, "legibility")
    if not os.path.exists(exe):
        subprocess.run(["swiftc", "-O", "-o", exe, os.path.join(SKILL, "legibility.swift")],
                       check=True, capture_output=True)
    try:
        r = subprocess.run([exe, path], capture_output=True, text=True, timeout=60)
        return json.loads(r.stdout or "[]")
    except Exception:
        return []


def verify(spec, png, qa_page, workdir):
    res = {"pass": True, "errors": [], "warnings": [], "info": {}}

    def fail(m):
        res["errors"].append(m)
        res["pass"] = False

    W, H = FORMATS[spec.get("format", "portrait")]
    im = Image.open(png).convert("RGB")
    if im.size != (W * SCALE, H * SCALE):
        fail("raster is %dx%d, expected %dx%d" % (im.size + (W * SCALE, H * SCALE)))

    # layout facts measured in the browser
    if not qa_page:
        fail("no QA data came back from Chrome (render did not finish)")
    else:
        res["info"]["fit_scale"] = qa_page["k"]
        res["info"]["min_type_px"] = qa_page["minpx"]
        res["info"]["headline_lines"] = qa_page.get("h1_lines")
        if not qa_page["fits"]:
            fail("content does not fit even at %d%% type: cut copy or drop a block, never shrink further"
                 % (K_MIN * 100))
        if not qa_page["fonts"]:
            fail("IBM Plex did not load, the render fell back to a system font")
        for fam, floor in FLOOR.items():
            if qa_page["minpx"][fam] < floor and qa_page["minpx"][fam] != 999:
                fail("%s type renders at %.1fpx, floor is %dpx (unreadable in a phone feed)"
                     % (fam, qa_page["minpx"][fam], floor))
        if qa_page["outside"]:
            fail("text sits outside the canvas: %s" % qa_page["outside"][:3])
        if qa_page["clipped"]:
            fail("text is clipped: %s" % qa_page["clipped"][:3])
        if qa_page["orphan"]:
            res["warnings"].append("headline ends on an orphan word: reword or rebalance the title")
        if qa_page.get("h1_lines", 0) > 3:
            res["warnings"].append("headline runs %d lines, 3 max reads as a headline" % qa_page["h1_lines"])
        if qa_page.get("fill") is not None and qa_page["fill"] < 0.4:
            res["warnings"].append("blocks fill only %d%% of the body: the page reads empty, add item text or a second block"
                                   % (qa_page["fill"] * 100))
        if qa_page["k"] < 0.9:
            res["warnings"].append("auto-fit shrank type to %d%%: the page is dense, consider cutting"
                                   % (qa_page["k"] * 100))

    # copy discipline
    texts = all_text(spec)
    joined = " ".join(texts)
    for ch in DASHES:
        if ch in joined:
            fail("em/en dash found (brand rule): %r" % next(t for t in texts if ch in t)[:60])
    if "!" in joined:
        fail("exclamation mark found (brand rule)")
    t = spec["title"]
    res["info"]["title_words"] = nwords(t)
    if nwords(t) > 12:
        fail("title is %d words, max 12: it is the 2-second takeaway, not a sentence" % nwords(t))
    elif nwords(t) > 9:
        res["warnings"].append("title is %d words, 9 or fewer lands harder" % nwords(t))
    if spec.get("lead") and nwords(spec["lead"]) > 30:
        fail("lead is %d words, max 30" % nwords(spec["lead"]))
    total = sum(nwords(x) for x in texts)
    res["info"]["total_words"] = total
    if total > 190:
        fail("%d words on one page, max 190: an infographic is not a document" % total)
    elif total > 150:
        res["warnings"].append("%d words: dense, 150 or fewer reads better" % total)
    blocks = spec.get("blocks", [])
    if len(blocks) > 3:
        fail("%d blocks on one page, max 3: split into a carousel" % len(blocks))
    for b in blocks:
        for it in b.get("items", []):
            if isinstance(it, dict) and it.get("text") and nwords(it["text"]) > 16:
                res["warnings"].append("item text over 16 words: %r" % it["text"][:50])
    data_blocks = [b for b in blocks if b.get("type") in ("stats", "bars")]
    if data_blocks and not spec.get("source"):
        fail("numbers without a source line: add \"source\" (brand rule: never improvise a statistic)")
    if spec.get("highlight") and spec["highlight"] not in t:
        res["warnings"].append("highlight %r not found in the title" % spec["highlight"])

    # the phone-feed test: can a machine read the title at 390px wide (LinkedIn mobile)
    phone = im.resize((390, int(390 * H / W)) if W <= H else (390, int(390 * H / W)), Image.LANCZOS)
    pp = os.path.join(workdir, "_phone.png")
    phone.save(pp)
    seen = " ".join(x["text"] for x in ocr(pp)).lower()
    tw = [w for w in re.findall(r"[a-z0-9%$€]+", t.lower()) if len(w) > 2]
    hit = sum(1 for w in tw if w in seen)
    res["info"]["title_readable_on_phone"] = "%d/%d" % (hit, len(tw))
    if tw and hit < max(1, int(len(tw) * 0.7)):
        fail("machine vision reads only %d of %d title words at phone size (390px): bigger or fewer words"
             % (hit, len(tw)))
    return res


# ---------------------------------------------------------------- proof

def proof(pngs, verdicts, out, W, H):
    """Master + phone-feed size + grayscale, per page, with the verdict."""
    try:
        mono = ImageFont.truetype(MONO_TTF, 15)
    except OSError:
        mono = ImageFont.load_default()
    pw = 560 if W <= H else 760
    ph = int(pw * H / W)
    phone_w = 390
    phone_h = int(phone_w * H / W)
    rows = []
    for png, v in zip(pngs, verdicts):
        im = Image.open(png).convert("RGB")
        a = im.resize((pw, ph), Image.LANCZOS)
        b = im.resize((phone_w, phone_h), Image.LANCZOS)
        g = b.convert("L").convert("RGB")
        rows.append((a, b, g, v, os.path.basename(png)))
    gap, top = 40, 44
    width = gap + pw + gap + phone_w + gap + phone_w + gap
    height = sum(top + ph + 80 for _ in rows) + gap
    sheet = Image.new("RGB", (width, height), "#f7f9fc")
    d = ImageDraw.Draw(sheet)
    y = gap
    for a, b, g, v, name in rows:
        verdict = "PASS" if v["pass"] else "FAIL"
        d.text((gap, y), "%s  %s" % (name, verdict), fill="#0f62fe" if v["pass"] else "#da1e28", font=mono)
        y += 26
        x = gap
        for img, cap in ((a, "MASTER"), (b, "PHONE FEED 390PX (LINKEDIN MOBILE)"), (g, "GRAYSCALE, NO BLUE")):
            sheet.paste(img, (x, y))
            d.rectangle([x - 1, y - 1, x + img.width, y + img.height], outline="#dde1e6")
            d.text((x, y + img.height + 10), cap, fill="#6f6f6f", font=mono)
            x += img.width + gap
        notes = (v["errors"] + v["warnings"])[:2]
        if notes:
            d.text((gap, y + ph + 34), "  |  ".join(n[:90] for n in notes), fill="#525252", font=mono)
        y += ph + 80
    sheet.save(out)
    return out


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("spec")
    ap.add_argument("-o", "--outdir")
    a = ap.parse_args()
    data = json.load(open(a.spec))
    pages = data if isinstance(data, list) else [data]
    fmt = pages[0].get("format", "portrait")
    if fmt not in FORMATS:
        raise SystemExit("format must be one of %s" % ", ".join(FORMATS))
    for p in pages:
        if p.get("format", "portrait") != fmt:
            raise SystemExit("all pages of a carousel share one format")
        if not p.get("title"):
            raise SystemExit("every page needs a title")
    slug = pages[0].get("slug") or re.sub(r"[^a-z0-9]+", "-", pages[0]["title"].lower()).strip("-")[:40]
    slug = "hitl-ig-%s-%s" % (slug, dt.date.today().strftime("%Y%m%d"))
    outdir = os.path.abspath(os.path.expanduser(a.outdir or os.path.dirname(os.path.abspath(a.spec))))
    os.makedirs(outdir, exist_ok=True)

    pngs, pdf, qa, html = render(pages, outdir, slug)
    open(os.path.join(outdir, slug + ".html"), "w").write(html)
    work = tempfile.mkdtemp(prefix="hitl-ig-v-")
    verdicts = []
    for i, (p, png) in enumerate(zip(pages, pngs)):
        qp = qa["pages"][i] if i < len(qa.get("pages", [])) else None
        verdicts.append(verify(p, png, qp, work))
    W, H = FORMATS[fmt]
    pr = proof(pngs, verdicts, os.path.join(outdir, slug + "-proof.png"), W, H)
    report = {"pass": all(v["pass"] for v in verdicts), "pngs": pngs,
              "pdf": pdf if os.path.exists(pdf) else None, "proof": pr,
              "size": "%dx%d @%dx" % (W, H, SCALE), "pages": verdicts}
    open(os.path.join(outdir, slug + "-check.json"), "w").write(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))
    sys.exit(0 if report["pass"] else 1)


if __name__ == "__main__":
    main()
