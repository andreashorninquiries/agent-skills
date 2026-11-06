#!/usr/bin/env python3
"""Smoke test + webinar demo: builds the six-slide "AI Agent Workshop" LinkedIn carousel
in the active Paper file over the HTTP bridge, screenshots each slide, exports PNGs.

  python3 demo_carousel.py [--file "HITL · Webinar carousel"] [--out /path/for/screenshots]
"""
import sys, os, json, argparse, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hitl_kit import *  # noqa
import paper_bridge as pb

W, H, GAP = 1080, 1350, 120

SLIDES = [
    dict(dark=True, eyebrow="The AI Agent Workshop · Aug 26",
         title=["Build AI agents", "in minutes, not months"], size=88, lh=96,
         sub="No slides. The mental model, the components every agent is made of, and a full build from a blank screen."),
    dict(eyebrow="01 · The mental model",
         title=["An agent is a loop,", "not a chatbot"], size=80, lh=88,
         sub="Goal in, plan, act with tools, check the result, repeat. The human sets the goal and approves the moments that matter."),
    dict(eyebrow="02 · The components",
         title=["Five parts, every time"], size=80, lh=88,
         items=["Model", "Instructions", "Tools", "Memory", "Guardrails"]),
    dict(eyebrow="03 · The live build",
         title=["Blank screen to working agent"], size=80, lh=88,
         sub="One brief, one skill file, one run. You watch it read, decide, act and report back. Then you change one line and it behaves differently."),
    dict(eyebrow="04 · Proof",
         title=["The workforce that runs hitl.es"], size=76, lh=84,
         numbers=[("16", "Agents"), ("1", "Human"), ("38K", "Readers"), ("100+", "AI projects")]),
    dict(dark=True, eyebrow="Cohort 2 · Sep 1-24 · doors close Aug 28",
         title=["AI in production,", "humans in the loop"], size=84, lh=92,
         cta="hitl.es/cohort"),
]


def slide_html(i, s):
    dark = s.get("dark", False)
    n = f"{i+1} / {len(SLIDES)}"
    parts = [eyebrow(s["eyebrow"], dark=dark)]
    if dark:
        parts.append(heading_dark(s["title"], s["size"], s["lh"], 500, "flex-start", maxw=W - 2 * 96))
    else:
        parts.append(heading(s["title"], s["size"], s["lh"], 500, maxw=W - 2 * 96))
    if s.get("sub"):
        col = "var(--color-soft-dark)" if dark else "var(--color-soft)"
        parts.append(paragraph(s["sub"], 28, 40, col, maxw=760))
    if s.get("items"):
        rows = "".join(
            f'<div style="display:flex;flex-direction:row;align-items:center;gap:24px;padding:18px 0;border-top:1px solid var(--color-line)">'
            f'<span style="{MONO};font-size:16px;line-height:22px;width:48px">0{k+1}</span>'
            f'<span style="{SERIF};font-weight:400;font-size:40px;line-height:48px;color:var(--color-ink)">{it}</span></div>'
            for k, it in enumerate(s["items"]))
        parts.append(f'<div style="display:flex;flex-direction:column;width:{W-192}px;margin-top:8px">{rows}</div>')
    if s.get("numbers"):
        parts.append('<div style="display:flex;flex-direction:row;flex-wrap:wrap;gap:40px 64px;margin-top:16px">'
                     + "".join(number(a, b, 96, 100) for a, b in s["numbers"]) + "</div>")
    if s.get("cta"):
        parts.append(f'<div style="display:flex;flex-direction:row;margin-top:16px">{button(s["cta"], "primary", dark=True)}</div>')
    return slide(W, H, "".join(parts), dark=dark, pad=96, footer_right=n)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default="HITL · Webinar carousel")
    ap.add_argument("--out", default=os.getcwd())
    ap.add_argument("--no-export", action="store_true")
    a = ap.parse_args()
    if pb.check() != 0:
        sys.exit(1)
    pb.open_file(a.file)
    pb.ensure_tokens()
    old = [b["id"] for b in pb.jtext(pb.call("get_basic_info")).get("artboards", []) if b.get("name", "").startswith("Slide ")]
    if old:
        pb.call("delete_nodes", {"nodeIds": old}); print("replaced", len(old), "old slides")
    ids = []
    for i, s in enumerate(SLIDES):
        ab = pb.artboard(f"Slide {i+1:02d}", W, i * (W + GAP), 0, H)
        html = slide_html(i, s)
        assert "—" not in html and "–" not in html, "dash rule"
        tmp = os.path.join(a.out, f"_slide{i+1}.html"); open(tmp, "w").write(html)
        pb.write("insert-children", ab, tmp); os.remove(tmp)
        ids.append(ab)
    time.sleep(3)
    for i, ab in enumerate(ids):
        pb.shot(ab, os.path.join(a.out, f"slide-{i+1:02d}.png"), wait=0.5)
    if not a.no_export:
        for ab in ids:
            pb.export(ab, "png", 2)
    pb.finish()
    print(json.dumps({"file": a.file, "slides": ids}))


if __name__ == "__main__":
    main()
