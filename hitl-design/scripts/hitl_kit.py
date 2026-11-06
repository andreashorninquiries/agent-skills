#!/usr/bin/env python3
"""hitl.es design system as HTML building blocks for Paper's write_html.

Import from Python (`from hitl_kit import *`) or render one block from the CLI:
  python3 hitl_kit.py render '{"block":"heading","lines":["AI everywhere.","Humans in charge"],"size":84,"lh":92,"weight":500,"align":"center"}'
  python3 hitl_kit.py blocks        # list block names + args
  python3 hitl_kit.py tokens        # the token set as JSON (what ensure-tokens creates)

Every block uses the file's design tokens (var(--color-*), var(--font-*)), so run
`paper_bridge.py ensure-tokens` (or create_tokens natively) once per file.

Rules baked in (BRAND-CANON + hub DESIGN.md + "quiet by default" 2026-08-21):
- Display = IBM Plex Serif, never below 24px. Body = Plex Sans. Labels = Plex Mono 500, caps, muted.
- One accent (#0F62FE on white, #4589FF on dark) reserved for action + the blue period.
- Buttons 2px radius, cards 12px, photos 16px, inputs 10px. Hairlines #DDE1E6. No shadows, no gradients.
- Paper flattens inline <span style=color> inside a text run, so headings are built word-by-word
  in a wrapping flex row and the period is its own text node. Use heading(), never <h1> with a <span>.
"""
import json, sys

# ---------------------------------------------------------------- tokens
TOKENS = []
def _t(t, n, v): TOKENS.append({"type": t, "name": n, "value": v})
for n, v in [("bg", "#FFFFFF"), ("bg-alt", "#F7F9FC"), ("ink", "#111111"), ("soft", "#525252"), ("muted", "#6F6F6F"),
             ("line", "#DDE1E6"), ("blue", "#0F62FE"), ("blue-dark", "#0043CE"), ("blue-soft", "#EDF5FF"),
             ("dark", "#161616"), ("ink-dark", "#F2EFE9"), ("soft-dark", "#8A9099"), ("muted-dark", "#78808C"),
             ("neon", "#4589FF"), ("line-dark", "#2C2C2C")]:
    _t("color", "--color-" + n, v)
_t("fontFamily", "--font-display", "IBM Plex Serif"); _t("fontFamily", "--font-sans", "IBM Plex Sans"); _t("fontFamily", "--font-mono", "IBM Plex Mono")
for n, v in [("h1", "76px"), ("h2", "48px"), ("h3", "32px"), ("h4", "24px"), ("lead", "21px"), ("body", "18px"), ("small", "15px"), ("mono", "13px"), ("micro", "12px")]:
    _t("fontSize", "--text-" + n, v)
for n, v in [("light", 300), ("regular", 400), ("medium", 500), ("semibold", 600), ("bold", 700)]:
    _t("fontWeight", "--font-weight-" + n, v)
for n, v in [("mono", "0.14em"), ("eyebrow", "0.18em"), ("wordmark", "0.045em"), ("normal", "0em")]:
    _t("letterSpacing", "--tracking-" + n, v)
for n, v in [("h1", "82px"), ("h2", "56px"), ("h3", "40px"), ("h4", "31px"), ("lead", "30px"), ("body", "29px"), ("small", "23px"), ("mono", "18px")]:
    _t("lineHeight", "--leading-" + n, v)
for n, v in [("btn", "2px"), ("card", "12px"), ("photo", "16px"), ("input", "10px")]:
    _t("radius", "--radius-" + n, v)
for n, v in [("xs", "8px"), ("sm", "16px"), ("md", "24px"), ("lg", "44px"), ("xl", "96px")]:
    _t("spacing", "--spacing-" + n, v)
_t("container", "--container-max", "1180px"); _t("breakpoint", "--breakpoint-desktop", "1440px"); _t("breakpoint", "--breakpoint-mobile", "390px")

# ---------------------------------------------------------------- style strings
SERIF = "font-family:var(--font-display);letter-spacing:0em"
SANS = "font-family:var(--font-sans)"
MONO = ("font-family:var(--font-mono);font-weight:500;font-size:12px;line-height:16px;letter-spacing:var(--tracking-mono);"
        "text-transform:uppercase;color:var(--color-muted);white-space:nowrap")
MONO_DARK = MONO.replace("var(--color-muted)", "var(--color-muted-dark)")
LINK = MONO.replace("var(--color-muted)", "var(--color-blue)")
LINK_DARK = MONO.replace("var(--color-muted)", "var(--color-neon)")
BTN = ("display:flex;align-items:center;justify-content:center;padding:13px 24px;border-radius:var(--radius-btn);"
       "background-color:var(--color-blue);color:#FFFFFF;font-family:var(--font-sans);font-weight:600;font-size:15px;line-height:20px;white-space:nowrap")
BTN_DARK = BTN.replace("var(--color-blue)", "var(--color-neon)")
GHOST = ("display:flex;align-items:center;justify-content:center;padding:12px 23px;border-radius:var(--radius-btn);border:1px solid var(--color-ink);"
         "color:var(--color-ink);font-family:var(--font-sans);font-weight:600;font-size:15px;line-height:20px;white-space:nowrap")
GHOST_DARK = GHOST.replace("border:1px solid var(--color-ink)", "border:1px solid rgba(242,239,233,0.5)").replace("color:var(--color-ink)", "color:var(--color-ink-dark)")
INPUT = ("display:flex;align-items:center;height:48px;padding:0 16px;border:1px solid var(--color-line);border-radius:var(--radius-input);"
         "background-color:var(--color-bg);font-family:var(--font-sans);font-size:15px;line-height:20px;color:var(--color-muted)")
LOOP_PATH = "M40 50 C40 26 70 26 100 50 C130 74 160 74 160 50 C160 26 130 26 100 50 C70 74 40 74 40 50"


def body(size=18, lh=29, color="var(--color-soft)", maxw=None, weight=400, align=None):
    s = f"margin:0;{SANS};font-weight:{weight};font-size:{size}px;line-height:{lh}px;color:{color}"
    if maxw: s += f";max-width:{maxw}px"
    if align: s += f";text-align:{align}"
    return s


# ---------------------------------------------------------------- blocks
def mark(w=30, h=15, color="var(--color-blue)", sw=12):
    """The open-loop logomark (BRAND-CANON 5b)."""
    return (f'<svg viewBox="0 0 200 100" style="width:{w}px;height:{h}px;flex-shrink:0" fill="none" stroke="{color}" '
            f'stroke-width="{sw}" stroke-linecap="round"><path d="{LOOP_PATH}"/></svg>')


def wordmark(dark=False, scale=1.0):
    """Lockup: mark + HUMAN IN THE LOOP, LOOP in accent. Identical on every surface."""
    ink = "var(--color-ink-dark)" if dark else "var(--color-ink)"
    acc = "var(--color-neon)" if dark else "var(--color-blue)"
    fs = round(15 * scale, 1); mw, mh = round(30 * scale), round(15 * scale)
    t = f"{SANS};font-weight:700;font-size:{fs}px;line-height:{fs}px;letter-spacing:var(--tracking-wordmark);white-space:nowrap"
    return (f'<div style="display:flex;flex-direction:row;align-items:center;gap:{round(12*scale)}px">{mark(mw, mh, acc)}'
            f'<div style="display:flex;flex-direction:row;column-gap:{round(4*scale)}px"><span style="{t};color:{ink}">HUMAN IN THE</span>'
            f'<span style="{t};color:{acc}">LOOP</span></div></div>')


def eyebrow(text, dark=False, accent=False):
    """Mono label. Muted by default (quiet-by-default rule); accent only for a callout."""
    s = MONO_DARK if dark else MONO
    if accent: s = LINK_DARK if dark else LINK
    return f'<span style="{s}">{text}</span>'


def heading(lines, size=48, lh=56, weight=400, color="var(--color-ink)", dot="var(--color-blue)", align="flex-start", maxw=None):
    """Serif display heading. lines = list of strings; a blue period is appended to the last word.
    Each word is its own text node inside a wrapping flex row, so wrapping stays natural and the period keeps its colour."""
    if isinstance(lines, str): lines = [lines]
    gap = round(size * 0.24)
    ts = f"{SERIF};font-weight:{weight};font-size:{size}px;line-height:{lh}px;color:{color};white-space:nowrap"
    rows = []
    for li, line in enumerate(lines):
        words = line.split(" "); spans = []
        for wi, w in enumerate(words):
            last = li == len(lines) - 1 and wi == len(words) - 1
            if last and dot:
                spans.append(f'<div style="display:flex;flex-direction:row"><span style="{ts}">{w}</span><span style="{ts};color:{dot}">.</span></div>')
            else:
                spans.append(f'<span style="{ts}">{w}</span>')
        mw = f";max-width:{maxw}px" if maxw else ""
        rows.append(f'<div style="display:flex;flex-direction:row;flex-wrap:wrap;justify-content:{align};column-gap:{gap}px;row-gap:0px{mw}">{"".join(spans)}</div>')
    return f'<div style="display:flex;flex-direction:column;align-items:{align}">{"".join(rows)}</div>'


def heading_dark(lines, size=52, lh=60, weight=400, align="center", maxw=None):
    return heading(lines, size, lh, weight, "var(--color-ink-dark)", "var(--color-neon)", align, maxw)


def paragraph(text, size=18, lh=29, color="var(--color-soft)", maxw=None, align=None, weight=400):
    return f'<p style="{body(size, lh, color, maxw, weight, align)}">{text}</p>'


def button(label, kind="primary", dark=False, width=None):
    s = {"primary": BTN_DARK if dark else BTN, "ghost": GHOST_DARK if dark else GHOST}[kind]
    if width: s += f";width:{width}px"
    return f'<span style="{s}">{label}</span>'


def link(label, dark=False):
    return f'<span style="{LINK_DARK if dark else LINK}">{label}</span>'


def chip(text):
    """Mono fact chip: 'SEP 1-24 · LIVE'."""
    return (f'<span style="{MONO};letter-spacing:0.1em;padding:9px 14px;border:1px solid var(--color-line);'
            f'border-radius:var(--radius-btn);background-color:var(--color-bg)">{text}</span>')


def chips(items):
    return f'<div style="display:flex;flex-direction:row;flex-wrap:wrap;gap:8px">{"".join(chip(i) for i in items)}</div>'


def number(n, label, size=48, lh=52):
    """Serif figure + mono label (proof numbers)."""
    return (f'<div style="display:flex;flex-direction:column;gap:8px;flex-shrink:0"><span style="{SERIF};font-weight:400;font-size:{size}px;'
            f'line-height:{lh}px;color:var(--color-ink);white-space:nowrap">{n}</span>{eyebrow(label)}</div>')


def card(kicker, title, text, cta=None, width=None, pad="44px 44px", title_size=32, title_lh=40):
    """White card, 12px radius, 44px padding (3-up) or 36px 40px (4-up)."""
    ws = f"width:{width}px;" if width else "flex:1;"
    cta_html = f'<div style="flex:1"></div>{link(cta)}' if cta else ""
    return (f'<div style="display:flex;flex-direction:column;gap:14px;{ws}padding:{pad};border:1px solid var(--color-line);'
            f'border-radius:var(--radius-card);background-color:var(--color-bg)">{eyebrow(kicker)}'
            f'{heading([title], title_size, title_lh, maxw=420)}{paragraph(text, 16.5, 26)}{cta_html}</div>')


def form(button_label="Subscribe free", input_width=300, stacked=False, width=None):
    if stacked:
        w = width or input_width
        return (f'<div style="display:flex;flex-direction:column;gap:8px;width:{w}px"><span style="{INPUT};width:{w}px">you@company.com</span>'
                f'<span style="{BTN};height:48px;width:{w}px">{button_label}</span></div>')
    return (f'<div style="display:flex;flex-direction:row;gap:8px;align-items:center"><span style="{INPUT};width:{input_width}px">you@company.com</span>'
            f'<span style="{BTN};height:48px">{button_label}</span></div>')


def callout(kicker, text, button_label=None):
    """Blue-soft callout box (#EDF5FF, 1px blue border)."""
    b = f'<span style="{GHOST}">{button_label}</span>' if button_label else ""
    return (f'<div style="display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:24px;padding:24px 32px;'
            f'border:1px solid var(--color-blue);border-radius:8px;background-color:var(--color-blue-soft)">'
            f'<div style="display:flex;flex-direction:column;gap:6px">{eyebrow(kicker, accent=True)}{paragraph(text, 17, 26, "var(--color-ink)")}</div>{b}</div>')


def nav(width, links, cta_label, cta_kind="primary", pad=130):
    return (f'<div style="display:flex;flex-direction:row;align-items:center;justify-content:space-between;width:{width}px;height:72px;'
            f'padding:0 {pad}px;border-bottom:1px solid var(--color-line);background-color:var(--color-bg)">{wordmark()}'
            f'<div style="display:flex;flex-direction:row;gap:32px;{SANS};font-weight:400;font-size:15px;line-height:20px;color:var(--color-soft)">'
            f'{"".join(f"<span>{l}</span>" for l in links)}</div>{button(cta_label, cta_kind)}</div>')


def closing_band(width, buttons_html, pad=130, size=52, lh=60):
    """The one dark band: loop mark, signature line, CTA(s)."""
    return (f'<div style="display:flex;flex-direction:column;align-items:center;width:{width}px;padding:96px {pad}px;gap:28px;background-color:var(--color-dark)">'
            f'{mark(120, 60, "var(--color-neon)", 4)}{heading_dark(["AI in production,", "humans in the loop"], size, lh)}'
            f'<div style="display:flex;flex-direction:row;gap:12px;margin-top:8px">{buttons_html}</div></div>')


def footer(width, links, pad=130):
    return (f'<div style="display:flex;flex-direction:column;width:{width}px;padding:36px {pad}px 32px;gap:28px;background-color:var(--color-dark);border-top:1px solid var(--color-line-dark)">'
            f'<div style="display:flex;flex-direction:row;align-items:center;justify-content:space-between">{wordmark(True)}'
            f'<div style="display:flex;flex-direction:row;gap:28px;{SANS};font-weight:400;font-size:14px;line-height:20px;color:var(--color-soft-dark)">{"".join(f"<span>{l}</span>" for l in links)}</div></div>'
            f'<div style="display:flex;flex-direction:row;align-items:center;justify-content:space-between;padding-top:20px;border-top:1px solid var(--color-line-dark)">'
            f'{eyebrow("© 2026 Human in the Loop", dark=True)}{eyebrow("Impressum &amp; Privacy", dark=True)}</div></div>')


def section(width, inner, pad="80px 130px", bg="var(--color-bg)", gap=24, top_line=False, bottom_line=False, direction="column", align=None):
    """Full-width band wrapper. Sections are stacked in the artboard's flex column."""
    b = (";border-top:1px solid var(--color-line)" if top_line else "") + (";border-bottom:1px solid var(--color-line)" if bottom_line else "")
    a = f";align-items:{align}" if align else ""
    return f'<div style="display:flex;flex-direction:{direction};width:{width}px;padding:{pad};gap:{gap}px;background-color:{bg}{b}{a}">{inner}</div>'


def slide(w, h, inner, dark=False, pad=96, footer_left=None, footer_right=None, grid=False):
    """Fixed-size social/carousel slide: content column + lockup footer row."""
    bg = "var(--color-dark)" if dark else "var(--color-bg)"
    fl = footer_left if footer_left is not None else wordmark(dark, 1.4)
    fr = eyebrow(footer_right, dark=dark) if footer_right else ""
    return (f'<div style="display:flex;flex-direction:column;justify-content:space-between;width:{w}px;height:{h}px;padding:{pad}px;background-color:{bg}">'
            f'<div style="display:flex;flex-direction:column;gap:32px">{inner}</div>'
            f'<div style="display:flex;flex-direction:row;align-items:center;justify-content:space-between">{fl}{fr}</div></div>')


BLOCKS = {
    "mark": mark, "wordmark": wordmark, "eyebrow": eyebrow, "heading": heading, "heading_dark": heading_dark, "paragraph": paragraph,
    "button": button, "link": link, "chip": chip, "chips": chips, "number": number, "card": card, "form": form, "callout": callout,
    "nav": nav, "closing_band": closing_band, "footer": footer, "section": section, "slide": slide,
}


def render(spec):
    spec = dict(spec); fn = BLOCKS[spec.pop("block")]
    return fn(**spec)


if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help"):
        print(__doc__); sys.exit(0)
    if sys.argv[1] == "tokens":
        print(json.dumps(TOKENS, indent=1))
    elif sys.argv[1] == "blocks":
        import inspect
        for k, f in BLOCKS.items():
            print(f"{k}{inspect.signature(f)}")
    elif sys.argv[1] == "render":
        print(render(json.loads(sys.argv[2])))
    else:
        print(__doc__); sys.exit(2)
