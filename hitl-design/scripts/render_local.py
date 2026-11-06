#!/usr/bin/env python3
"""Fallback renderer: the same hitl_kit HTML, rendered to PNG by headless Chrome, no Paper needed.

Use when Paper is down or its weekly MCP quota is used up. Output is pixel-equivalent to the
Paper artboard because both consume the same HTML + token values.

  python3 render_local.py --html slide.html --w 1080 --h 1350 --out slide.png [--scale 2]
  python3 render_local.py --demo --out /dir          # renders the six webinar carousel slides
  python3 render_local.py --html page.html --w 1440 --fit --out page.png   # page: height from content

Also writes the wrapped .html next to the PNG so it can be opened in a browser during a demo.
"""
import argparse, os, subprocess, sys, json, glob

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from hitl_kit import TOKENS  # noqa

CHROME = next((p for p in [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
] if os.path.exists(p)), None)

FONTS = ("https://fonts.googleapis.com/css2?family=IBM+Plex+Serif:wght@400;500&family=IBM+Plex+Sans:wght@300;400;500;600;700"
         "&family=IBM+Plex+Mono:wght@400;500&display=swap")


def token_css():
    return "\n".join(f"  {t['name']}: {t['value']};" for t in TOKENS)


def wrap(inner, w, fit=False, h=None):
    body_h = "" if fit else f"height:{h}px;overflow:hidden;"
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>hitl.es render</title>
<link rel="stylesheet" href="{FONTS}">
<style>
:root {{
{token_css()}
}}
html,body {{ margin:0; padding:0; background:#fff; }}
body {{ width:{w}px; {body_h} font-family: var(--font-sans); -webkit-font-smoothing:antialiased; }}
body > div {{ box-sizing:border-box; }}
* {{ box-sizing:border-box; }}
p {{ margin:0; }}
</style></head><body>{inner}</body></html>"""


def render(inner, w, h, out, scale=2, fit=False, timeout=45):
    html_path = os.path.splitext(out)[0] + ".html"
    open(html_path, "w").write(wrap(inner, w, fit, h))
    if not CHROME:
        print("no Chrome found; wrote", html_path); return html_path
    if fit:
        h = h or 4000
    profile = os.path.join(os.path.dirname(os.path.abspath(out)) or ".", ".chrome-profile")
    cmd = [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
           f"--user-data-dir={profile}", f"--force-device-scale-factor={scale}", f"--window-size={w},{h}",
           "--virtual-time-budget=8000", f"--screenshot={os.path.abspath(out)}", "file://" + os.path.abspath(html_path)]
    try:
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=timeout)
    except subprocess.TimeoutExpired:
        pass  # Chrome sometimes lingers after writing the file; the PNG is already on disk
    if os.path.exists(out):
        print("saved", out); return out
    raise SystemExit("render_local: Chrome produced no screenshot for " + html_path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--html"); ap.add_argument("--w", type=int, default=1080); ap.add_argument("--h", type=int, default=1350)
    ap.add_argument("--out", required=True); ap.add_argument("--scale", type=int, default=2)
    ap.add_argument("--fit", action="store_true"); ap.add_argument("--demo", action="store_true")
    a = ap.parse_args()
    if a.demo:
        import demo_carousel as dc
        os.makedirs(a.out, exist_ok=True)
        outs = []
        for i, s in enumerate(dc.SLIDES):
            html = dc.slide_html(i, s)
            outs.append(render(html, dc.W, dc.H, os.path.join(a.out, f"slide-{i+1:02d}.png"), a.scale))
        print(json.dumps(outs, indent=1)); return
    inner = open(a.html).read()
    render(inner, a.w, a.h, a.out, a.scale, a.fit)


if __name__ == "__main__":
    main()
