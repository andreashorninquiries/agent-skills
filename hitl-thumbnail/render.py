#!/usr/bin/env python3
"""Human in the Loop newsletter thumbnails: render, crop-proof, verify.

Master canvas is 1200x630. Every surface that shows the thumbnail crops it
differently, so the renderer keeps all content inside the 3:2 safe zone and the
proof sheet shows the real crops at their real display sizes.

  render.py spec.json [-o OUTDIR]     spec is a JSON object or an array of them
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

from PIL import Image, ImageDraw, ImageFilter, ImageFont

SKILL = os.path.dirname(os.path.abspath(__file__))
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

W, H = 1200, 630
SAFE_X = 128          # 3:2 crop keeps x 128..1072
PAD_Y = 52
SCALE = 2             # render at 2x, downsample for crisp type

MONO_TTF = os.path.expanduser("~/Library/Fonts/IBMPlexMono-Medium.ttf")
SANS_TTF = os.path.expanduser("~/Library/Fonts/IBMPlexSansMedium.ttf")

LOOP = ("M40 50 C40 26 70 26 100 50 C130 74 160 74 160 50 "
        "C160 26 130 26 100 50 C70 74 40 74 40 50")

LIGHT = dict(bg="#ffffff", alt="#f7f9fc", ink="#111111", soft="#525252",
             muted="#6f6f6f", line="#dde1e6", blue="#0f62fe", tint="#edf5ff")
DARK = dict(bg="#161616", alt="#1e1e1e", ink="#f2efe9", soft="#8a9099",
            muted="#78808c", line="rgba(242,239,233,0.14)", blue="#4589ff",
            tint="#22262b")

# Type floors, in master px. Anything below 34px is unreadable on the 350px
# archive card, so the renderer refuses to emit it.
FLOOR = 34


# ---------------------------------------------------------------- html

def font_face_css():
    faces = [("IBM Plex Sans", 300, "ibm-plex-sans-300"),
             ("IBM Plex Sans", 400, "ibm-plex-sans-400"),
             ("IBM Plex Sans", 500, "ibm-plex-sans-500"),
             ("IBM Plex Sans", 600, "ibm-plex-sans-600"),
             ("IBM Plex Sans", 700, "ibm-plex-sans-700"),
             ("IBM Plex Serif", 400, "ibm-plex-serif-400"),
             ("IBM Plex Serif", 500, "ibm-plex-serif-500"),
             ("IBM Plex Mono", 400, "ibm-plex-mono-400"),
             ("IBM Plex Mono", 500, "ibm-plex-mono-500")]
    out = []
    for family, weight, stem in faces:
        path = os.path.join(SKILL, "fonts", stem + ".woff2")
        b64 = base64.b64encode(open(path, "rb").read()).decode()
        out.append("@font-face{font-family:'%s';font-style:normal;font-weight:%d;"
                   "font-display:block;src:url(data:font/woff2;base64,%s) format('woff2')}"
                   % (family, weight, b64))
    return "".join(out)


def esc(s):
    return (str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def mark_svg(w, h, stroke, color="currentColor"):
    return ('<svg width="%d" height="%d" viewBox="0 0 200 100" fill="none">'
            '<path d="%s" stroke="%s" stroke-width="%s" stroke-linecap="round"/></svg>'
            % (w, h, LOOP, color, stroke))


def headline_html(text, highlight):
    t = esc(text)
    if highlight:
        h = esc(highlight)
        if h in t:
            t = t.replace(h, '<em>%s</em>' % h, 1)
    return t


def build_html(spec, probe=False):
    surface = spec.get("surface", "light")
    c = DARK if surface == "dark" else LIGHT
    layout = spec.get("layout", "statement")
    css = """
    *{margin:0;padding:0;box-sizing:border-box}
    html,body{width:%(W)dpx;height:%(H)dpx;overflow:hidden}
    body{background:%(bg)s;color:%(ink)s;
         font-family:'IBM Plex Sans',sans-serif;-webkit-font-smoothing:antialiased}
    .canvas{position:relative;width:%(W)dpx;height:%(H)dpx;
            padding:%(pady)dpx %(safe)dpx;display:grid;grid-template-rows:1fr auto;row-gap:30px;
            overflow:hidden}
    .deco{position:absolute;right:-372px;top:50%%;transform:translateY(-50%%);
          color:%(blue)s;pointer-events:none}
    .deco.hide{display:none}
    .deco.full{right:%(safe)dpx}
    .stack{position:relative;z-index:2;display:flex;flex-direction:column;min-height:0;
           align-self:center;width:100%%}
    .canvas.has-mark .stack{max-width:700px}
    .canvas.has-mark h1{max-width:none}
    .eyebrow{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:26px;
             line-height:1.4;letter-spacing:.18em;text-transform:uppercase;color:%(blue)s;
             margin-bottom:20px}
    h1{font-family:'IBM Plex Serif',serif;font-weight:500;font-size:96px;line-height:1.06;
       letter-spacing:normal;text-wrap:balance;max-width:16ch}
    h1 em{font-style:normal;color:%(blue)s}
    .deck{font-family:'IBM Plex Sans',sans-serif;font-weight:300;font-size:36px;
          line-height:1.45;color:%(soft)s;margin-top:22px;max-width:26ch}
    .footer{position:relative;z-index:2;display:flex;align-items:flex-end;
            justify-content:space-between}
    .lockup{display:flex;align-items:center;gap:16px;color:%(ink)s}
    .wm{display:flex;flex-direction:column;align-items:flex-start;line-height:1}
    .wm-main{font-weight:700;font-size:30px;letter-spacing:.045em;text-transform:uppercase;
             white-space:nowrap}
    .wm-main em{font-style:normal;color:%(blue)s}
    .wm-sub{display:flex;align-items:center;gap:10px;font-weight:400;font-size:18px;
            letter-spacing:.3em;text-transform:uppercase;color:%(muted)s;margin-top:9px;
            white-space:nowrap}
    .wm-sub i{display:block;height:2px;width:34px;background:%(blue)s}
    .url{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:26px;
         letter-spacing:.04em;color:%(muted)s}
    /* stat */
    .stat-v{font-family:'IBM Plex Serif',serif;font-weight:500;font-size:260px;line-height:.92;
            color:%(blue)s;letter-spacing:-.01em}
    .stat-l{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:28px;line-height:1.4;
            letter-spacing:.1em;text-transform:uppercase;color:%(ink)s;margin-top:22px}
    .stat-n{font-family:'IBM Plex Sans',sans-serif;font-weight:400;font-size:34px;line-height:1.45;
            color:%(soft)s;margin-top:14px;max-width:38ch}
    /* versus */
    .vs{display:grid;grid-template-columns:1fr 88px 1fr;align-items:center;gap:0;margin-top:8px}
    .vs-col{padding:22px 0}
    .vs-col.r{padding-left:44px;border-left:1px solid %(line)s}
    .vs-k{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:26px;letter-spacing:.1em;
          text-transform:uppercase;color:%(muted)s;margin-bottom:18px}
    .vs-t{font-family:'IBM Plex Serif',serif;font-weight:400;font-size:64px;line-height:1.15}
    .vs-n{font-family:'IBM Plex Sans',sans-serif;font-weight:400;font-size:34px;line-height:1.4;
          color:%(soft)s;margin-top:16px}
    .vs-mid{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:28px;
            letter-spacing:.1em;color:%(blue)s;text-align:center;text-transform:uppercase}
    /* frame (screenshot / photo right, type left) */
    .frame{display:grid;grid-template-columns:1fr 448px;gap:56px;align-items:center;width:100%%}
    .frame .col{min-width:0}
    .frame h1{max-width:none}
    .shot{width:448px;height:322px;border-radius:12px;border:1px solid %(line)s;
          overflow:hidden;background:%(alt)s}
    .shot img{width:100%%;height:100%%;object-fit:cover;display:block}
    .shot.contain{padding:16px;background:%(alt)s}
    .shot.contain img{object-fit:contain}
    /* ladder */
    .rows{margin-top:34px;display:flex;flex-direction:column;gap:0}
    .row{display:flex;align-items:baseline;gap:24px;padding:17px 0;
         border-top:1px solid %(line)s}
    .row:last-child{border-bottom:1px solid %(line)s}
    .row .n{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:28px;
            letter-spacing:.06em;color:%(blue)s;width:56px;flex:none}
    .row .t{font-family:'IBM Plex Sans',sans-serif;font-weight:500;font-size:38px;line-height:1.3}
    .row .m{font-family:'IBM Plex Mono',monospace;font-weight:500;font-size:26px;
            letter-spacing:.06em;color:%(muted)s;margin-left:auto;white-space:nowrap}
    """ % dict(W=W, H=H, pady=PAD_Y, safe=SAFE_X, **c)

    body = []
    deco = bool(spec.get("mark", False)) and layout in ("statement", "stat")
    motif = spec.get("motif")
    if motif and layout in ("statement", "stat"):
        body.append('<div class="deco full%s">%s</div>' % (" hide" if probe else "", motif))
    elif deco:
        full = spec.get("mark") == "full"
        body.append('<div class="deco%s%s">%s</div>'
                    % (" hide" if probe else "", " full" if full else "",
                       mark_svg(300, 150, 6, c["blue"]) if full else mark_svg(760, 380, 5, c["blue"])))

    stack = []
    if spec.get("eyebrow"):
        stack.append('<div class="eyebrow">%s</div>' % esc(spec["eyebrow"]))

    if layout == "stat":
        st = spec.get("stat", {})
        stack.append('<div class="stat-v">%s</div>' % esc(st.get("value", "")))
        if st.get("label"):
            stack.append('<div class="stat-l">%s</div>' % esc(st["label"]))
        if st.get("note"):
            stack.append('<div class="stat-n">%s</div>' % esc(st["note"]))
    else:
        if spec.get("headline"):
            stack.append('<h1>%s</h1>' % headline_html(spec["headline"], spec.get("highlight")))
        if spec.get("deck"):
            stack.append('<p class="deck">%s</p>' % esc(spec["deck"]))

    if layout == "frame":
        src = spec.get("image")
        data = ""
        if src and os.path.exists(src):
            mime = "image/png" if src.lower().endswith(".png") else "image/jpeg"
            data = "data:%s;base64,%s" % (mime,
                                          base64.b64encode(open(src, "rb").read()).decode())
        fit = " contain" if spec.get("image_fit") == "contain" else ""
        stack = ['<div class="frame"><div class="col">%s</div>'
                 '<div class="shot%s"><img src="%s"/></div></div>'
                 % ("".join(stack), fit, data)]

    if layout == "versus":
        v = spec.get("versus", {})
        def col(side, cls):
            d = v.get(side, {})
            h = ['<div class="vs-col %s">' % cls]
            if d.get("kicker"):
                h.append('<div class="vs-k">%s</div>' % esc(d["kicker"]))
            h.append('<div class="vs-t">%s</div>' % esc(d.get("title", "")))
            if d.get("note"):
                h.append('<div class="vs-n">%s</div>' % esc(d["note"]))
            h.append('</div>')
            return "".join(h)
        stack.append('<div class="vs">%s<div class="vs-mid">%s</div>%s</div>'
                     % (col("left", "l"), esc(v.get("mid", "vs")), col("right", "r")))

    if layout == "ladder":
        rows = []
        for r in spec.get("rows", []):
            meta = '<span class="m">%s</span>' % esc(r["meta"]) if r.get("meta") else ""
            rows.append('<div class="row"><span class="n">%s</span>'
                        '<span class="t">%s</span>%s</div>'
                        % (esc(r.get("n", "")), esc(r.get("title", "")), meta))
        stack.append('<div class="rows">%s</div>' % "".join(rows))
    body.append('<div class="stack">%s</div>' % "".join(stack))

    qual = spec.get("qualifier", "By Andreas Horn")
    body.append(
        '<div class="footer"><div class="lockup">%s'
        '<div class="wm"><div class="wm-main">Human in the <em>Loop</em></div>'
        '<div class="wm-sub"><i></i>%s</div></div></div>'
        '<div class="url">%s</div></div>'
        % (mark_svg(60, 30, 12, c["blue"]), esc(qual), esc(spec.get("url", "hitl.es"))))

    # Auto-fit: shrink the display type until the content fits the safe canvas.
    # If it still does not fit at the smallest allowed size, the page paints a
    # magenta overflow flag that verify() picks up as a hard error.
    ranges = {"statement": (72, 96), "versus": (48, 72), "ladder": (46, 64),
              "stat": (56, 72), "frame": (52, 76)}
    hmin, hmax = ranges.get(layout, (72, 96))
    hmin = spec.get("min_headline", hmin)
    hmax = spec.get("max_headline", hmax)
    fit_js = """
    (function(){
      var canvas=document.querySelector('.canvas');
      var stack=document.querySelector('.stack');
      var footer=document.querySelector('.footer');
      var cs=getComputedStyle(canvas);
      var avail=canvas.clientHeight-parseFloat(cs.paddingTop)
                -parseFloat(cs.paddingBottom)-footer.offsetHeight-30;
      var groups=[['h1',%(hmin)d,%(hmax)d],['.stat-v',150,260],['.vs-t',44,64],
                  ['.row .t',34,38],['.deck',34,36],['.stat-n',34,34],['.vs-n',34,34]];
      function wide(){
        var bad=false;
        stack.querySelectorAll('h1,.vs-t,.stat-v').forEach(function(el){
          if(el.scrollWidth>el.clientWidth+1) bad=true;
        });
        return bad;
      }
      var fit=false;
      for(var f=1.0; f>=0.56; f-=0.02){
        groups.forEach(function(g){
          document.querySelectorAll(g[0]).forEach(function(el){
            el.style.fontSize=Math.max(g[1],Math.round(g[2]*f))+'px';
          });
        });
        if(stack.scrollHeight<=avail && !wide()){ fit=true; break; }
      }
      if(!fit){
        var flag=document.createElement('div');
        flag.style.cssText='position:absolute;right:0;top:0;width:14px;height:8px;'+
                           'background:#ff00ff;z-index:99';
        canvas.appendChild(flag);
      }
    })();
    """ % dict(hmin=hmin, hmax=hmax)

    return ("<!doctype html><html><head><meta charset='utf-8'><style>%s%s</style></head>"
            "<body><div class='canvas%s'>%s</div><script>%s</script></body></html>"
            % (font_face_css(), css, " has-mark" if deco else "",
               "".join(body), fit_js))


# ---------------------------------------------------------------- render

def shoot(html, out_png):
    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, "t.html")
        open(src, "w").write(html)
        raw = os.path.join(td, "raw.png")
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                        "--force-device-scale-factor=%d" % SCALE,
                        "--virtual-time-budget=6000",
                        "--window-size=%d,%d" % (W, H),
                        "--screenshot=" + raw, "file://" + src],
                       check=True, capture_output=True)
        im = Image.open(raw).convert("RGB")
        if im.size != (W, H):
            im = im.resize((W, H), Image.LANCZOS)
        im.save(out_png)
    return out_png


# ---------------------------------------------------------------- checks

def crop_ratio(im, ratio):
    """Center-crop like CSS object-fit:cover into the given aspect ratio."""
    w, h = im.size
    if w / h > ratio:
        nw = int(round(h * ratio))
        box = ((w - nw) // 2, 0, (w - nw) // 2 + nw, h)
    else:
        nh = int(round(w / ratio))
        box = (0, (h - nh) // 2, w, (h - nh) // 2 + nh)
    return im.crop(box)


def ink_bbox(im, bg_is_dark):
    g = im.convert("L")
    thr = 60 if bg_is_dark else 235
    mask = g.point(lambda p: 255 if (p > thr if bg_is_dark else p < thr) else 0)
    return mask.getbbox(), mask


def ocr(path):
    exe = os.path.join(SKILL, "ocr", "legibility")
    if not os.path.exists(exe):
        src = os.path.join(SKILL, "ocr", "legibility.swift")
        subprocess.run(["swiftc", "-O", "-o", exe, src], check=True, capture_output=True)
    try:
        r = subprocess.run([exe, path], capture_output=True, text=True, timeout=60)
        return json.loads(r.stdout or "[]")
    except Exception:
        return []


def words(s):
    return [w for w in re.split(r"[^A-Za-z0-9%€$.]+", s.lower()) if w]


def verify(png, spec, workdir):
    im = Image.open(png).convert("RGB")
    dark = spec.get("surface") == "dark"
    res = {"pass": True, "errors": [], "warnings": [], "info": {}}

    def fail(m):
        res["errors"].append(m); res["pass"] = False

    if im.size != (W, H):
        fail("canvas is %dx%d, must be %dx%d" % (im.size + (W, H)))

    # overflow flag painted by the auto-fit script
    if im.getpixel((W - 6, 3)) == (255, 0, 255):
        fail("the copy does not fit at the minimum type size - cut words, "
             "the type may not go below the 34px floor")

    # 1. safe zone: nothing outside the 3:2 crop (probe render hides the deco mark)
    probe = os.path.join(workdir, "_probe.png")
    shoot(build_html(spec, probe=True), probe)
    bbox, _ = ink_bbox(Image.open(probe).convert("RGB"), dark)
    res["info"]["content_bbox"] = bbox
    if bbox:
        if bbox[0] < SAFE_X - 2 or bbox[2] > W - SAFE_X + 2:
            fail("content crosses the 3:2 safe zone (x %d..%d, allowed %d..%d) - "
                 "it will be cut off on the hitl.es archive card"
                 % (bbox[0], bbox[2], SAFE_X, W - SAFE_X))
        if bbox[1] < 20 or bbox[3] > H - 20:
            fail("content touches the top/bottom edge")

    # 2. copy discipline
    hl = spec.get("headline", "")
    if hl:
        n = len(words(hl))
        res["info"]["headline_words"] = n
        res["info"]["headline_chars"] = len(hl)
        if n > 8:
            fail("headline is %d words - max 8, it turns to mush on a 350px card" % n)
        elif n > 6:
            res["warnings"].append("headline is %d words - 6 or fewer reads better small" % n)
        if len(hl) > 58:
            fail("headline is %d characters - max 58" % len(hl))
    if spec.get("deck") and len(spec["deck"]) > 72:
        fail("deck is %d characters - max 72, one line only" % len(spec["deck"]))
    if spec.get("highlight"):
        if spec["highlight"] not in hl:
            res["warnings"].append("highlight %r is not in the headline, no blue phrase "
                                   "rendered" % spec["highlight"])
        else:
            hw = len(words(spec["highlight"]))
            if hw > 3 or (hl and hw / max(1, len(words(hl))) > 0.45):
                res["warnings"].append("the blue phrase is %d words - highlight the two or "
                                       "three load-bearing words, not half the headline" % hw)

    # 3. whitespace: the canon wants >= 40% of the canvas empty
    g = im.convert("L")
    px = list(g.getdata())
    empty = sum(1 for p in px if (p < 40 if dark else p > 244)) / len(px)
    res["info"]["empty_ratio"] = round(empty, 3)
    if empty < 0.40:
        res["warnings"].append("only %.0f%% of the canvas is empty - the canon wants 40%%+"
                               % (empty * 100))

    # 4. the small-card test: OCR the real 350px archive card
    card = crop_ratio(im, 3 / 2).resize((350, 233), Image.LANCZOS)
    card_path = os.path.join(workdir, "_card350.png")
    card.save(card_path)
    seen = ocr(card_path)
    text = " ".join(t["text"] for t in seen).lower()
    res["info"]["ocr_small"] = [t["text"] for t in seen]
    if hl:
        hw = words(hl)
        hit = sum(1 for w in hw if w in text)
        res["info"]["headline_words_readable_at_350px"] = "%d/%d" % (hit, len(hw))
        if hit < max(2, int(len(hw) * 0.6)):
            fail("machine vision reads only %d of %d headline words on the 350px archive card - "
                 "the type is too small or too tight" % (hit, len(hw)))
    note = spec.get("stat", {}).get("note", "")
    if note and len(note) > 48:
        res["warnings"].append("stat note is %d characters - keep it under 48 so it stays "
                               "on one line" % len(note))

    if spec.get("layout") == "stat":
        val = spec.get("stat", {}).get("value", "")
        if val and val.lower().rstrip("%") not in text.replace(" ", ""):
            res["warnings"].append("the stat value did not survive the 350px downscale")

    return res


# ---------------------------------------------------------------- proof sheet

def proof_sheet(png, out, verdict):
    im = Image.open(png).convert("RGB")
    mono = ImageFont.truetype(MONO_TTF, 15)
    mono_s = ImageFont.truetype(MONO_TTF, 13)
    sans = ImageFont.truetype(SANS_TTF, 15)

    panels = []
    # (label, image, note)
    panels.append(("MASTER 1200x630 - beehiiv, OG, LinkedIn",
                   im.resize((760, 399), Image.LANCZOS), "full canvas, nothing cropped"))
    lead = crop_ratio(im, 16 / 9).resize((627, 353), Image.LANCZOS)
    panels.append(("HITL.ES LEAD CARD 16:9 @627px", lead, "actual size on the archive page"))
    card = crop_ratio(im, 3 / 2).resize((350, 233), Image.LANCZOS)
    panels.append(("HITL.ES ARCHIVE CARD 3:2 @350px", card, "actual size - the hard test"))
    panels.append(("SQUINT TEST (350px card, blurred)",
                   card.filter(ImageFilter.GaussianBlur(1.4)),
                   "hierarchy must still read"))
    panels.append(("GRAYSCALE @350px", card.convert("L").convert("RGB"),
                   "must survive without the blue"))
    sq = crop_ratio(im, 1.0).resize((233, 233), Image.LANCZOS)
    panels.append(("SQUARE CROP @233px (Slack/X compact)", sq, "lockup may be cut - acceptable"))

    pad, gap, top = 28, 30, 96
    col1 = max(p[1].width for p in panels[:1] + panels[1:2])
    x1 = pad
    x2 = pad + 760 + gap
    # layout: left column = master + lead + card; right column = squint + gray + square
    left, right, lh, rh = [], [], 0, 0
    for p in panels:
        if lh <= rh:
            left.append(p); lh += p[1].height + 64
        else:
            right.append(p); rh += p[1].height + 64

    def col_height(ps):
        return sum(p[1].height + 46 for p in ps)

    height = top + max(col_height(left), col_height(right)) + pad
    width = pad + 760 + gap + max(p[1].width for p in right) + pad
    sheet = Image.new("RGB", (width, height), "#f7f9fc")
    d = ImageDraw.Draw(sheet)

    d.text((pad, 26), "HUMAN IN THE LOOP - THUMBNAIL PROOF", font=ImageFont.truetype(MONO_TTF, 19),
           fill="#111111")
    status = "PASS" if verdict["pass"] else "FAIL"
    d.text((pad, 54), "%s  -  %s" % (status, os.path.basename(png)), font=mono_s,
           fill="#0f62fe" if verdict["pass"] else "#da1e28")

    def draw_col(ps, x):
        y = top
        for label, img, note in ps:
            d.text((x, y), label, font=mono_s, fill="#111111")
            d.text((x + 0, y + 18), note, font=sans, fill="#6f6f6f")
            sheet.paste(img, (x, y + 42))
            d.rectangle([x, y + 42, x + img.width, y + 42 + img.height], outline="#dde1e6")
            y += img.height + 46 + 18
        return y

    draw_col(left, x1)
    draw_col(right, x2)
    sheet.save(out)
    return out


# ---------------------------------------------------------------- cli

def slugify(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:48] or "thumb"


def run_one(spec, outdir):
    os.makedirs(outdir, exist_ok=True)
    date = spec.get("date") or dt.date.today().strftime("%Y%m%d")
    slug = spec.get("slug") or slugify(spec.get("headline") or spec.get("eyebrow") or "thumb")
    base = os.path.join(outdir, "hitl-thumb-%s-%s" % (slug, date))
    png = base + ".png"
    shoot(build_html(spec), png)
    verdict = verify(png, spec, outdir)
    verdict["file"] = png
    proof = proof_sheet(png, base + "-proof.png", verdict)
    verdict["proof"] = proof
    json.dump(verdict, open(base + "-check.json", "w"), indent=2)
    for tmp in ("_probe.png", "_card350.png"):
        p = os.path.join(outdir, tmp)
        if os.path.exists(p):
            os.remove(p)
    return verdict


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", nargs="?", help="spec JSON (object or array)")
    ap.add_argument("-o", "--outdir", default=".")
    a = ap.parse_args()

    if not a.spec:
        ap.error("a spec JSON file is required")
    data = json.load(open(a.spec))
    specs = data if isinstance(data, list) else [data]
    results = []
    for s in specs:
        v = run_one(s, a.outdir)
        results.append(v)
        print(json.dumps(v, indent=2))
    sys.exit(0 if all(r["pass"] for r in results) else 1)


if __name__ == "__main__":
    main()
