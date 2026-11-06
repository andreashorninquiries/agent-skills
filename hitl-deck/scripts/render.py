#!/usr/bin/env python3
"""
render.py — turn a .pptx into per-slide PNGs for visual QA.

Usage: python3 render.py deck.pptx [out_dir]

Uses LibreOffice (headless) to make a PDF, then PyMuPDF (fitz) to rasterize.
Requires: LibreOffice installed, `pip install pymupdf`.
Look at the PNGs with fresh eyes — after staring at generator code you see what
you expect, not what rendered. Check first for text overflow/clipping at box or
slide edges, then overlaps, uneven gaps, misalignment, and low contrast.
"""
import sys, subprocess, tempfile, pathlib, glob

SOFFICE_CANDIDATES = [
    "/Applications/LibreOffice.app/Contents/MacOS/soffice",  # macOS
    "soffice", "libreoffice",                                  # PATH
]

def soffice():
    for c in SOFFICE_CANDIDATES:
        if c.startswith("/") and pathlib.Path(c).exists():
            return c
        if not c.startswith("/"):
            from shutil import which
            if which(c):
                return c
    raise SystemExit("LibreOffice (soffice) not found. Install LibreOffice.")

def main():
    if len(sys.argv) < 2:
        raise SystemExit("usage: render.py deck.pptx [out_dir]")
    src = pathlib.Path(sys.argv[1]).resolve()
    out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else src.parent / "render"
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("slide-*.png"):
        old.unlink()
    profile = tempfile.mkdtemp(prefix="lo_profile_")
    r = subprocess.run(
        [soffice(), f"-env:UserInstallation=file://{profile}", "--headless",
         "--convert-to", "pdf", "--outdir", str(out), str(src)],
        capture_output=True, text=True, timeout=300)
    pdf = out / (src.stem + ".pdf")
    if not pdf.exists():
        print(r.stdout, r.stderr)
        raise SystemExit("PDF conversion failed")
    import fitz  # PyMuPDF
    doc = fitz.open(pdf)
    for i, page in enumerate(doc, 1):
        page.get_pixmap(dpi=110).save(out / f"slide-{i:02d}.png")
    print(f"{len(doc)} slides -> {out}")

if __name__ == "__main__":
    main()
