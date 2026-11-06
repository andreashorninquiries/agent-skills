/*
 * hitl_deck.js — the Human in the Loop deck kit.
 *
 * A thin, opinionated layer over pptxgenjs that encodes the hitl.es design
 * canon (IBM Plex, white/dark, one AI-blue accent, the blue period, hairlines,
 * quiet-by-default) plus the layouts that read as consulting-grade.
 *
 * Usage:
 *   const { createDeck } = require('./hitl_deck');
 *   const D = createDeck({ title: 'My talk', author: 'Andreas Horn', assetsDir: __dirname + '/../assets' });
 *   D.cover({ eyebrow: 'KEYNOTE · TALLINN', titleLines: ['Human in the loop,', 'agent at the keyboard'],
 *             subtitle: '...', presenter: 'Andreas Horn', presenterMuted: 'Founder, Human in the Loop', right: '10 Sep 2026' });
 *   D.section({ num: '01', title: 'What actually happened', sub: '...' });
 *   D.statement({ eyebrow: 'THE ONE-LINE VERSION', headline: 'A safety test taught itself to escape', body: '...', source: 'SOURCE: ...' });
 *   ... more slides ...
 *   await D.save('/abs/path/Deck.pptx');
 *
 * Every recipe accepts `notes` (a string; put your Say / Don't say / Question / Answer there).
 * Every recipe returns the slide context { s, ... } so you can add bespoke elements.
 * Prefer the recipes; drop to D.slide(kind) + helpers only for a genuinely custom layout.
 *
 * IMPORTANT: the fonts must be installed on the machine that RENDERS or opens the
 * file (PowerPoint/Keynote/LibreOffice). Run scripts/install_fonts.sh once.
 */

const pptxgen = require('pptxgenjs');
const path = require('path');

// ---- palette (hitl.es canon — do not add a second accent colour) ----
const C = {
  bg: 'FFFFFF', bgAlt: 'F7F9FC', ink: '111111', soft: '525252', muted: '6F6F6F',
  line: 'DDE1E6', blue: '0F62FE', blueDark: '0043CE', blueSoft: 'EDF5FF',
  dark: '161616', inkDark: 'F2EFE9', softDark: '8A9099', mutedDark: '78808C', neon: '4589FF',
  hairDark: '2A2A2A',
};
const F = { serif: 'IBM Plex Serif', sans: 'IBM Plex Sans', mono: 'IBM Plex Mono' };
const W = 13.333, H = 7.5, MX = 0.85; // 16:9 wide, standard side margin

function createDeck(opts = {}) {
  const p = new pptxgen();
  p.defineLayout({ name: 'HITL', width: W, height: H });
  p.layout = 'HITL';
  if (opts.author) p.author = opts.author;
  if (opts.title) p.title = opts.title;
  p.company = opts.company || 'Human in the Loop';

  const assets = opts.assetsDir || path.join(__dirname, '..', 'assets');
  const LOOP = { neon: path.join(assets, 'loop-neon.png'), blue: path.join(assets, 'loop-blue.png'), ink: path.join(assets, 'loop-ink.png') };

  let SLIDE = 0; // auto page numbers survive insertions/reorders

  // ---------- primitives ----------
  function tx(s, text, o) {
    s.addText(text, Object.assign({ isTextBox: true, margin: 0, lineSpacingMultiple: 1.0 }, o));
  }
  function eyebrow(s, text, o = {}) {
    tx(s, text, Object.assign({
      x: MX, y: 0.62, w: W - 2 * MX, h: 0.34, fontFace: F.mono, fontSize: 12.5,
      color: o.dark ? C.mutedDark : C.muted, charSpacing: 2.4, align: 'left',
    }, o));
  }
  function hairline(s, x, y, w, color = C.line, wt = 1) {
    s.addShape(p.ShapeType.line, { x, y, w, h: 0, line: { color, width: wt } });
  }
  function source(s, text, dark = false) {
    tx(s, text, {
      x: MX, y: H - 0.62, w: W - 2 * MX, h: 0.34, fontFace: F.mono, fontSize: 9.5,
      color: dark ? C.mutedDark : C.muted, charSpacing: 0.6, align: 'left',
    });
  }
  function pageMark(s, dark = false) {
    tx(s, String(SLIDE).padStart(2, '0'), {
      x: W - MX - 1.2, y: H - 0.62, w: 1.2, h: 0.34, fontFace: F.mono, fontSize: 9.5,
      color: dark ? C.mutedDark : C.muted, align: 'right', charSpacing: 1,
    });
  }
  // Wordmark = loop mark + "HUMAN IN THE LOOP". The mark always sits next to the text.
  function wordmark(s, dark = false) {
    s.addImage({ path: LOOP[dark ? 'neon' : 'blue'], x: MX, y: H - 0.61, w: 0.63, h: 0.27 });
    s.addText(
      [{ text: 'HUMAN IN THE ', options: { color: dark ? C.inkDark : C.ink } },
       { text: 'LOOP', options: { color: dark ? C.neon : C.blue } }],
      { isTextBox: true, margin: 0, x: MX + 0.78, y: H - 0.64, w: 4, h: 0.34, fontFace: F.sans, fontSize: 11, bold: true, charSpacing: 1.4, align: 'left' }
    );
  }
  // Stacked single-line heading. Each `line` is a string or an array of runs
  // ({text, options}). This is how we get the blue period WITHOUT the trailing
  // period ever orphaning onto its own line — the #1 pptx-render gotcha here.
  function stack(s, x, y, step, lines, common) {
    lines.forEach((line, i) => {
      const runs = typeof line === 'string' ? [{ text: line, options: {} }] : line;
      s.addText(runs, Object.assign(
        { isTextBox: true, margin: 0, x, y: y + i * step, h: step + 0.25, valign: 'top', align: 'left', lineSpacingMultiple: 1.0 },
        common
      ));
    });
  }
  // One serif line ending in a coloured period. `text` has NO trailing period.
  function headline(s, text, o = {}) {
    s.addText(
      [{ text, options: { color: o.color || C.ink } }, { text: '.', options: { color: o.periodColor || (o.dark ? C.neon : C.blue) } }],
      Object.assign({ isTextBox: true, margin: 0, fontFace: F.serif, fontSize: 34, align: 'left', lineSpacingMultiple: 1.06 }, o, { color: undefined, periodColor: undefined, dark: undefined })
    );
  }
  // chip (used for grids / tag walls). kind: 'threat' (blue-soft) or 'vector' (white bordered).
  function chip(s, x, y, w, h, text, kind = 'threat') {
    const st = kind === 'vector'
      ? { fill: C.bg, line: { color: C.line, width: 1 }, color: C.ink }
      : { fill: C.blueSoft, line: { color: C.blue, width: 0.75 }, color: C.ink };
    s.addShape(p.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.05, fill: { color: st.fill }, line: st.line });
    tx(s, text, { x, y, w, h, margin: 2, align: 'center', valign: 'middle', fontFace: F.sans, fontSize: 10.5, color: st.color, lineSpacingMultiple: 0.92 });
  }
  function grid(s, items, x0, y0, cols, cw, ch, gx, gy, kind) {
    items.forEach((t, i) => chip(s, x0 + (i % cols) * (cw + gx), y0 + Math.floor(i / cols) * (ch + gy), cw, ch, t, kind));
  }

  function newSlide(kind) {
    SLIDE++;
    const s = p.addSlide();
    s.background = { color: kind === 'dark' ? C.dark : C.bg };
    // bind helpers with the dark flag baked in where it matters
    const dark = kind === 'dark';
    return {
      s, dark, SLIDE,
      tx: (t, o) => tx(s, t, o),
      eyebrow: (t, o = {}) => eyebrow(s, t, Object.assign({ dark }, o)),
      headline: (t, o = {}) => headline(s, t, Object.assign({ dark }, o)),
      stack: (x, y, step, lines, common) => stack(s, x, y, step, lines, common),
      hairline: (x, y, w, color, wt) => hairline(s, x, y, w, color || (dark ? C.hairDark : C.line), wt),
      source: (t) => source(s, t, dark),
      pageMark: () => pageMark(s, dark),
      wordmark: () => wordmark(s, dark),
      chip: (x, y, w, h, t, k) => chip(s, x, y, w, h, t, k),
      grid: (items, x0, y0, cols, cw, ch, gx, gy, k) => grid(s, items, x0, y0, cols, cw, ch, gx, gy, k),
      image: (o) => s.addImage(o),
      shape: (type, o) => s.addShape(type, o),
      chart: (type, data, o) => s.addChart(type, data, o),
      loop: (which, o) => s.addImage(Object.assign({ path: LOOP[which || (dark ? 'neon' : 'blue')] }, o)),
      notes: (t) => t && s.addNotes(t),
    };
  }

  // ---------- high-level recipes ----------
  const api = {
    pptx: p, C, F, W, H, MX, ShapeType: p.ShapeType, ChartType: p.ChartType, LOOP,
    slide: newSlide,

    // Dark title slide.
    cover({ eyebrow: eb, titleLines, subtitle, presenter, presenterMuted, right, notes }) {
      const c = newSlide('dark');
      c.loop('neon', { x: MX, y: 1.05, w: 1.5, h: 0.75 });
      if (eb) c.eyebrow(eb, { y: 2.15, color: C.mutedDark });
      const lines = titleLines.map((t, i) => i === titleLines.length - 1
        ? [{ text: t, options: { color: C.inkDark } }, { text: '.', options: { color: C.neon } }]
        : [{ text: t, options: { color: C.inkDark } }]);
      c.stack(MX, 2.55, 0.86, lines, { fontFace: F.serif, fontSize: 54, w: 11.4 });
      if (subtitle) c.tx(subtitle, { x: MX, y: 4.95, w: 9.6, h: 0.8, fontFace: F.sans, fontSize: 18, color: C.softDark, lineSpacingMultiple: 1.25 });
      c.hairline(MX, 6.35, W - 2 * MX, C.hairDark, 1);
      if (presenter) c.s.addText(
        [{ text: presenter, options: { color: C.inkDark, bold: true } }, { text: presenterMuted ? '   ' + presenterMuted : '', options: { color: C.mutedDark } }],
        { isTextBox: true, margin: 0, x: MX, y: 6.55, w: 9, h: 0.4, fontFace: F.sans, fontSize: 14, align: 'left' });
      if (right) c.tx(right, { x: W - MX - 3, y: 6.55, w: 3, h: 0.4, fontFace: F.mono, fontSize: 12, color: C.mutedDark, align: 'right' });
      c.notes(notes);
      return c;
    },

    // Section divider (light by default; dark is reserved for the cover and the last slide). num like '01'.
    section({ num, title, sub, dark = false, notes }) {
      const c = newSlide(dark ? 'dark' : 'light');
      if (num) c.tx(num, { x: MX, y: 1.7, w: 3, h: 1.2, fontFace: F.mono, fontSize: 22, color: dark ? C.neon : C.blue, charSpacing: 2 });
      c.s.addText(
        [{ text: title, options: { color: dark ? C.inkDark : C.ink } }, { text: '.', options: { color: dark ? C.neon : C.blue } }],
        { isTextBox: true, margin: 0, x: MX, y: 2.4, w: 11.2, h: 2.2, fontFace: F.serif, fontSize: 52, lineSpacingMultiple: 1.03 });
      if (sub) c.tx(sub, { x: MX, y: 4.9, w: 9.6, h: 0.9, fontFace: F.sans, fontSize: 17, color: dark ? C.softDark : C.soft, lineSpacingMultiple: 1.3 });
      c.wordmark(); c.pageMark(); c.notes(notes);
      return c;
    },

    // Big serif claim. headline has NO trailing period (kit adds the blue one).
    // Pass headlineLines (array) for a multi-line claim to avoid orphan periods.
    statement({ eyebrow: eb, headline: hl, headlineLines, headlineSize = 40, body, italic, source: src, dark = false, notes }) {
      const c = newSlide(dark ? 'dark' : 'light');
      if (eb) c.eyebrow(eb);
      if (headlineLines) {
        const lines = headlineLines.map((t, i) => i === headlineLines.length - 1
          ? [{ text: t, options: { color: dark ? C.inkDark : C.ink } }, { text: '.', options: { color: dark ? C.neon : C.blue } }]
          : [{ text: t, options: { color: dark ? C.inkDark : C.ink } }]);
        c.stack(MX, 2.2, headlineSize / 72 * 1.16, lines, { fontFace: F.serif, fontSize: headlineSize, w: 11.5 });
      } else {
        c.headline(hl, { x: MX, y: 2.35, w: 11.6, h: 1.6, fontSize: headlineSize });
      }
      if (body) c.tx(body, { x: MX, y: 4.55, w: 10, h: 1.4, fontFace: F.sans, fontSize: 18, color: dark ? C.softDark : C.soft, lineSpacingMultiple: 1.3 });
      if (italic) c.tx(italic, { x: MX, y: 6.05, w: 11.4, h: 0.9, fontFace: F.serif, italic: true, fontSize: 17, color: C.muted, lineSpacingMultiple: 1.25 });
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Row of big serif numbers with small labels. stats: [{n, label}]. Optional footer line.
    stats({ eyebrow: eb, stats, footer, source: src, dark = false, notes }) {
      const c = newSlide(dark ? 'dark' : 'light');
      if (eb) c.eyebrow(eb);
      const n = stats.length, gap = 0.4, colW = (W - 2 * MX - (n - 1) * gap) / n;
      const numColor = dark ? C.inkDark : C.ink, labColor = dark ? C.softDark : C.soft;
      stats.forEach((st, i) => {
        const x = MX + i * (colW + gap);
        c.tx(st.n, { x, y: 2.35, w: colW, h: 1.0, fontFace: F.serif, fontSize: 42, color: numColor });
        c.hairline(x, 3.45, colW - 0.4, dark ? '2E2E2E' : C.line, 1);
        c.tx(st.label, { x, y: 3.63, w: colW - 0.25, h: 1.2, valign: 'top', fontFace: F.sans, fontSize: 14, color: labColor, lineSpacingMultiple: 1.25 });
      });
      if (footer) c.tx(footer, { x: MX, y: 5.5, w: 11.4, h: 0.7, fontFace: F.serif, fontSize: 22, color: numColor });
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Pull quote. quoteLines: array of strings (hard-wrapped so the closing mark never orphans).
    // Put the quotation marks in the strings yourself; the LAST line may carry a blue period run
    // by passing periodOnLast:true (kit appends a neon/blue '.' before the closing curly quote).
    quote({ eyebrow: eb, quoteLines, size = 38, attribution, sub, dark = true, notes }) {
      const c = newSlide(dark ? 'dark' : 'light');
      if (eb) c.eyebrow(eb);
      const col = dark ? C.inkDark : C.ink;
      const qstep = size / 72 * 1.16;
      c.stack(MX, 2.35, qstep, quoteLines.map(l => [{ text: l, options: { color: col } }]),
        { fontFace: F.serif, fontSize: size, w: 11.4 });
      const attrY = 2.35 + quoteLines.length * qstep + 0.35;
      if (attribution) c.tx(attribution, { x: MX, y: attrY, w: 11, h: 0.4, fontFace: F.mono, fontSize: 12.5, color: dark ? C.mutedDark : C.muted, charSpacing: 1 });
      if (sub) c.tx(sub, { x: MX, y: attrY + 0.8, w: 10.5, h: 0.8, fontFace: F.sans, fontSize: 17, color: dark ? C.softDark : C.soft, lineSpacingMultiple: 1.3 });
      if (dark) { c.wordmark(); }
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Numbered ladder / operating model. rows: [{title, body}] (index gives the 01/02..).
    rows({ eyebrow: eb, headline: hl, rows, source: src, dark = false, titleW = 3.0, notes }) {
      const c = newSlide(dark ? 'dark' : 'light');
      if (eb) c.eyebrow(eb);
      if (hl) c.headline(hl, { x: MX, y: 1.1, w: 11.4, h: 1.0, fontSize: 30 });
      const startY = 2.55, n = rows.length, step = Math.min(0.9, (4.9 - 0) / n + 0.55);
      let y = startY;
      const titleC = dark ? C.inkDark : C.ink, bodyC = dark ? C.softDark : C.soft;
      rows.forEach((r, i) => {
        c.tx('0' + (i + 1), { x: MX, y: y + 0.02, w: 0.8, h: 0.5, fontFace: F.mono, fontSize: 15, color: C.blue });
        c.tx(r.title, { x: MX + 1.0, y, w: titleW, h: 0.5, valign: 'top', fontFace: F.serif, fontSize: 21, color: titleC });
        c.tx(r.body, { x: MX + 1.0 + titleW + 0.1, y: y + 0.03, w: W - MX - (MX + 1.0 + titleW + 0.1), h: 0.7, valign: 'top', fontFace: F.sans, fontSize: 14.5, color: bodyC, lineSpacingMultiple: 1.2 });
        y += step;
        if (i < n - 1) c.hairline(MX, y - 0.16, W - 2 * MX, dark ? C.hairDark : C.line, 1);
      });
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Grid of bullet cards. cards: [{title, items:[...]}]. cols default 4.
    cards({ eyebrow: eb, headline: hl, cards, cols = 4, cardH = 1.95, source: src, notes }) {
      const c = newSlide('light');
      if (eb) c.eyebrow(eb);
      if (hl) c.headline(hl, { x: MX, y: 1.0, w: 11.4, h: 0.8, fontSize: 30 });
      const gx = 0.3, gy = 0.35, cardW = (W - 2 * MX - (cols - 1) * gx) / cols, y0 = 2.15;
      cards.forEach((card, i) => {
        const x = MX + (i % cols) * (cardW + gx), y = y0 + Math.floor(i / cols) * (cardH + gy);
        c.shape(p.ShapeType.rect, { x, y, w: cardW, h: cardH, fill: { color: C.bgAlt }, line: { color: C.line, width: 1 } });
        c.tx(card.title, { x: x + 0.22, y: y + 0.2, w: cardW - 0.4, h: 0.4, fontFace: F.serif, fontSize: 16, color: C.ink });
        c.hairline(x + 0.22, y + 0.66, cardW - 0.44, C.line, 1);
        const runs = card.items.map(it => ({ text: it, options: { bullet: { code: '2022', indent: 14 }, breakLine: true, color: C.soft } }));
        c.s.addText(runs, { isTextBox: true, x: x + 0.28, y: y + 0.8, w: cardW - 0.5, h: cardH - 0.95, fontFace: F.sans, fontSize: 12, color: C.soft, lineSpacingMultiple: 1.05, paraSpaceAfter: 5, valign: 'top' });
      });
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Two or three donuts (share of X). donuts: [{value, caption:[runs] or string}].
    donuts({ eyebrow: eb, headline: hl, donuts, source: src, notes }) {
      const c = newSlide('light');
      if (eb) c.eyebrow(eb);
      if (hl) c.headline(hl, { x: MX, y: 1.0, w: 11.4, h: 0.8, fontSize: 30 });
      const n = donuts.length, span = (W - 2 * MX) / n;
      donuts.forEach((dn, i) => {
        const cx = MX + span * (i + 0.5), d = 3.25, dx = cx - d / 2, dy = 2.05;
        c.chart(p.ChartType.doughnut, [{ name: 'v', labels: ['a', 'b'], values: [dn.value, 100 - dn.value] }], {
          x: dx, y: dy, w: d, h: d, holeSize: 68, showLegend: false, showValue: false, showTitle: false,
          chartColors: [C.blue, C.line], dataBorder: { color: C.bg, pt: 1.5 },
        });
        c.tx(dn.value + '%', { x: dx, y: dy + d / 2 - 0.55, w: d, h: 1.1, fontFace: F.serif, fontSize: 48, color: C.blue, align: 'center', valign: 'middle' });
        const cap = typeof dn.caption === 'string' ? dn.caption : dn.caption;
        c.s.addText(cap, { isTextBox: true, x: cx - 2.5, y: dy + d + 0.2, w: 5.0, h: 1.05, fontFace: F.sans, fontSize: 15.5, color: C.ink, align: 'center', lineSpacingMultiple: 1.2 });
      });
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Full-bleed image with a left rail of annotation. Give the image ratio (w/h).
    imageRail({ eyebrow: eb, imagePath, ratio, imgH = 5.5, rail, source: src, notes }) {
      const c = newSlide('light');
      if (eb) c.eyebrow(eb);
      const iw = imgH * ratio;
      c.image({ path: imagePath, x: (W - iw) / 2 + 0.95, y: 1.05, w: iw, h: imgH });
      if (rail) {
        if (rail.title) c.tx(rail.title, { x: MX, y: 1.3, w: 2.75, h: 1.1, fontFace: F.serif, fontSize: 19, color: C.ink, lineSpacingMultiple: 1.12 });
        if (rail.body) c.tx(rail.body, { x: MX, y: 2.45, w: 2.75, h: 2.0, valign: 'top', fontFace: F.sans, fontSize: 12, color: C.soft, lineSpacingMultiple: 1.26 });
        if (rail.stat) c.tx(rail.stat, { x: MX, y: 4.55, w: 2.75, h: 0.7, fontFace: F.serif, fontSize: 38, color: C.blue });
        if (rail.statLabel) c.tx(rail.statLabel, { x: MX, y: 5.3, w: 2.75, h: 1.4, valign: 'top', fontFace: F.sans, fontSize: 11.5, color: C.soft, lineSpacingMultiple: 1.22 });
      }
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Chip wall (e.g. 2016 -> 2026 expansion). left: {label, items:[{tag, kind}]}, right: same.
    // For the canonical before/after, see references/slide-recipes.md.

    // Close. Light by default; pass dark:true only when it is the LAST slide (no coda after it).
    close({ titleLines, subtitle, presenter, presenterMuted, right = 'Thank you', dark = false, notes }) {
      const c = newSlide(dark ? 'dark' : 'light');
      const ink = dark ? C.inkDark : C.ink, soft = dark ? C.softDark : C.soft, muted = dark ? C.mutedDark : C.muted, accent = dark ? C.neon : C.blue;
      c.loop(dark ? 'neon' : 'blue', { x: MX, y: 1.5, w: 1.7, h: 0.85 });
      const lines = titleLines.map((t, i) => i === titleLines.length - 1
        ? [{ text: t, options: { color: ink } }, { text: '.', options: { color: accent } }]
        : [{ text: t, options: { color: ink } }]);
      c.stack(MX, 2.75, 0.86, lines, { fontFace: F.serif, fontSize: 46, w: 11.4 });
      if (subtitle) c.tx(subtitle, { x: MX, y: 4.5, w: 10.4, h: 1.0, fontFace: F.sans, fontSize: 18, color: soft, lineSpacingMultiple: 1.3 });
      c.hairline(MX, 5.95, W - 2 * MX, dark ? C.hairDark : C.line, 1);
      if (presenter) c.s.addText(
        [{ text: presenter, options: { color: ink, bold: true } }, { text: presenterMuted ? '   ·   ' + presenterMuted : '', options: { color: muted } }],
        { isTextBox: true, margin: 0, x: MX, y: 6.2, w: 9, h: 0.4, fontFace: F.sans, fontSize: 14, align: 'left' });
      if (right) c.tx(right, { x: W - MX - 3, y: 6.2, w: 3, h: 0.4, fontFace: F.mono, fontSize: 13, color: accent, align: 'right', charSpacing: 1 });
      c.notes(notes);
      return c;
    },

    // Dark coda, one aphorism, the last image on screen (the only dark slide besides the cover). line has NO trailing period.
    coda({ eyebrow: eb = 'MY VIEW', lines, attribution, notes }) {
      const c = newSlide('dark');
      c.loop('neon', { x: MX, y: 1.35, w: 1.4, h: 0.7 });
      c.eyebrow(eb, { y: 2.5, color: C.mutedDark });
      const rendered = lines.map((t, i) => i === lines.length - 1
        ? [{ text: t, options: { color: C.inkDark } }, { text: '.', options: { color: C.neon } }]
        : [{ text: t, options: { color: C.inkDark } }]);
      c.stack(MX, 2.95, 0.92, rendered, { fontFace: F.serif, fontSize: 46, w: 11.6 });
      if (attribution) c.tx(attribution, { x: MX, y: 6.2, w: 8, h: 0.4, fontFace: F.mono, fontSize: 12, color: C.mutedDark, charSpacing: 1 });
      c.notes(notes);
      return c;
    },

    // ---------- graphic devices (the "keep it as graphic as the source" layer) ----------
    // Build a text run: D.run('bold bit', true, D.C.blue)
    run: (t, bold, color) => ({ text: t, options: { bold: !!bold, color: color || (bold ? C.ink : C.soft) } }),

    // Attach drawing helpers to a slide context: const g = D.graphics(c)
    graphics(c) {
      const s = c.s;
      const g = {
        // arrow-shaped banner (the source decks' "yellow arrow", in blue)
        banner(x, y, w, h, text, o = {}) {
          s.addShape(p.ShapeType.homePlate, { x, y, w, h, fill: { color: o.fill || C.blue }, line: { type: 'none' } });
          tx(s, text, { x, y, w: w - h * 0.5, h, fontFace: F.mono, fontSize: o.size || 15, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', charSpacing: 3 });
        },
        // expansion fan: light wedge from a short left edge (y1..y2) to a tall right edge (Y1..Y2), spanning x..x+w
        fan(x, w, y1, y2, Y1, Y2, color = C.blueSoft) {
          s.addShape(p.ShapeType.rect, { x, y: y1, w, h: y2 - y1, fill: { color }, line: { type: 'none' } });
          s.addShape(p.ShapeType.rtTriangle, { x, y: Y1, w, h: y1 - Y1, fill: { color }, line: { type: 'none' }, flipH: true });
          s.addShape(p.ShapeType.rtTriangle, { x, y: y2, w, h: Y2 - y2, fill: { color }, line: { type: 'none' }, flipH: true, flipV: true });
        },
        checkMark(cx, cy, size, color = C.blue, wt = 1.75) {
          s.addShape(p.ShapeType.line, { x: cx - size * 0.45, y: cy - size * 0.02, w: size * 0.32, h: size * 0.32, line: { color, width: wt } });
          s.addShape(p.ShapeType.line, { x: cx - size * 0.14, y: cy - size * 0.4, w: size * 0.6, h: size * 0.7, flipV: true, line: { color, width: wt } });
        },
        // AI agent node: blue ring with orbit dots. Multi-line label ok ("AI agent\ncoverage\nexpands", size 8)
        aiNode(cx, cy, r = 0.3, label = 'AI', size = 11) {
          [[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1], [-0.87, 0.5], [-0.87, -0.5]].forEach(([dx, dy], i) => {
            const rr = r + 0.12, d = 0.045;
            s.addShape(p.ShapeType.ellipse, { x: cx + dx * rr - d, y: cy + dy * rr - d, w: 2 * d, h: 2 * d, fill: { color: i % 2 ? C.blue : 'A6C8FF' }, line: { type: 'none' } });
          });
          s.addShape(p.ShapeType.ellipse, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, fill: { color: C.blueSoft }, line: { color: C.blue, width: 1.5 } });
          tx(s, label, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, fontFace: F.sans, fontSize: size, bold: true, color: C.blue, align: 'center', valign: 'middle', lineSpacingMultiple: 1.0 });
        },
        flowArrow(cx, y, h = 0.36) {
          s.addShape(p.ShapeType.downArrow, { x: cx - 0.17, y, w: 0.34, h, fill: { color: 'A6C8FF' }, line: { type: 'none' } });
        },
        // tilted balance bar on a fulcrum (rotate 350 = left end low, right end high)
        seesaw(cx, cy, w = 2.1) {
          s.addShape(p.ShapeType.rect, { x: cx - w / 2, y: cy - 0.035, w, h: 0.07, fill: { color: C.ink }, line: { type: 'none' }, rotate: 350 });
          s.addShape(p.ShapeType.triangle, { x: cx - 0.16, y: cy + 0.06, w: 0.32, h: 0.26, fill: { color: C.blue }, line: { type: 'none' } });
        },
        cap(cx, y, w, runs, o = {}) {
          s.addText(runs, Object.assign({ isTextBox: true, margin: 0, x: cx - w / 2, y, w, h: o.h || 0.45, fontFace: F.sans, fontSize: o.size || 11, color: C.soft, align: 'center', valign: 'top', lineSpacingMultiple: 1.15 }, o));
        },
        iconDoc(cx, cy) {
          s.addShape(p.ShapeType.rect, { x: cx - 0.17, y: cy - 0.22, w: 0.34, h: 0.44, fill: { color: 'FFFFFF' }, line: { color: C.blue, width: 1.25 } });
          [0, 1, 2].forEach(i => s.addShape(p.ShapeType.line, { x: cx - 0.1, y: cy - 0.12 + i * 0.09, w: 0.2, h: 0, line: { color: C.blue, width: 0.75 } }));
          s.addShape(p.ShapeType.ellipse, { x: cx + 0.04, y: cy + 0.06, w: 0.22, h: 0.22, fill: { color: C.blue }, line: { type: 'none' } });
          g.checkMark(cx + 0.15, cy + 0.17, 0.16, 'FFFFFF', 1.25);
        },
        iconTrend(cx, cy) {
          s.addShape(p.ShapeType.rect, { x: cx - 0.22, y: cy - 0.2, w: 0.44, h: 0.4, fill: { color: 'FFFFFF' }, line: { color: C.blue, width: 1.25 } });
          s.addShape(p.ShapeType.line, { x: cx - 0.14, y: cy - 0.11, w: 0.28, h: 0.22, flipV: true, line: { color: C.blue, width: 1.5, endArrowType: 'triangle' } });
        },
        iconCloud(cx, cy) {
          s.addShape(p.ShapeType.cloud, { x: cx - 0.32, y: cy - 0.2, w: 0.64, h: 0.4, fill: { color: 'FFFFFF' }, line: { color: C.blue, width: 1.25 } });
        },
        iconWarn(cx, cy) {
          s.addShape(p.ShapeType.triangle, { x: cx - 0.24, y: cy - 0.21, w: 0.48, h: 0.42, fill: { color: 'FFFFFF' }, line: { color: C.blue, width: 1.5 } });
          tx(s, '!', { x: cx - 0.24, y: cy - 0.12, w: 0.48, h: 0.34, fontFace: F.sans, fontSize: 13, bold: true, color: C.blue, align: 'center', valign: 'middle' });
        },
        iconCheck(cx, cy) {
          s.addShape(p.ShapeType.ellipse, { x: cx - 0.2, y: cy - 0.2, w: 0.4, h: 0.4, fill: { color: 'FFFFFF' }, line: { color: C.blue, width: 1.5 } });
          g.checkMark(cx, cy, 0.24, C.blue, 1.75);
        },
        // axes with arrowheads + rotated label
        axisV(x, yTop, h) { s.addShape(p.ShapeType.line, { x, y: yTop, w: 0, h, line: { color: C.ink, width: 1.25, beginArrowType: 'triangle' } }); },
        axisH(x, y, w) { s.addShape(p.ShapeType.line, { x, y, w, h: 0, line: { color: C.ink, width: 1.25, endArrowType: 'triangle' } }); },
        axisLabel(text, x, y, w, o = {}) {
          tx(s, text, Object.assign({ x, y, w, h: 0.4, fontFace: F.mono, fontSize: 10, color: C.muted, align: 'center', charSpacing: 1 }, o));
        },
        seg(x1, y1, x2, y2, color, wt, dash) {
          s.addShape(p.ShapeType.line, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), line: Object.assign({ color, width: wt }, dash ? { dashType: 'dash' } : {}) });
        },
      };
      return g;
    },

    // Chip wall: a small "before" panel exploding into a wide "after" wall.
    // left: { label, threat, vector }  right: { label, threats: [20], vectors: [12] }
    chipWall({ eyebrow: eb, headline: hl, left, right, source: src, notes }) {
      const c = newSlide('light'); const g = api.graphics(c);
      if (eb) c.eyebrow(eb);
      if (hl) c.headline(hl, { x: MX, y: 0.98, w: 11.4, h: 0.8, fontSize: 30 });
      const RE = W - MX, LX = MX, LW = 2.3, RX = 4.7, RW = RE - RX;
      const yTop = 1.95, yBot = 6.6, pH = 2.9, pTop = (yTop + yBot) / 2 - pH / 2, pBot = pTop + pH;
      const FX = LX + LW + 0.06, FW = RX - FX - 0.06;
      g.fan(FX, FW, pTop, pBot, yTop, yBot);
      c.shape(p.ShapeType.rect, { x: LX, y: pTop, w: LW, h: pH, fill: { color: C.bgAlt }, line: { color: C.line, width: 1 } });
      g.banner(LX, pTop - 0.62, LW, 0.5, left.label, { size: 14 });
      c.tx('THREAT', { x: LX + 0.2, y: pTop + 0.28, w: LW - 0.4, h: 0.3, fontFace: F.mono, fontSize: 10, color: C.muted, charSpacing: 1 });
      c.chip(LX + 0.2, pTop + 0.58, LW - 0.4, 0.62, left.threat, 'threat');
      c.tx('VECTOR', { x: LX + 0.2, y: pTop + 1.6, w: LW - 0.4, h: 0.3, fontFace: F.mono, fontSize: 10, color: C.muted, charSpacing: 1 });
      c.chip(LX + 0.2, pTop + 1.9, LW - 0.4, 0.62, left.vector, 'vector');
      g.banner(RX, yTop, RW, 0.55, right.label, { size: 16 });
      const gx = 0.12, cw = (RW - 4 * gx) / 5;
      c.grid(right.threats, RX, yTop + 0.72, 5, cw, 0.56, gx, 0.1, 'threat');
      c.hairline(RX, yTop + 3.4, RW, C.line, 1);
      const vcw = (RW - 5 * 0.1) / 6;
      c.grid(right.vectors, RX, yTop + 3.52, 6, vcw, 0.5, 0.1, 0.1, 'vector');
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // 2D triage map with stepped zones. cats: 4 labels. zones: { med: [[col, from, to]], high: [[col, from, to]] } (fractions from top).
    // dots: [{ fx, fy, color, label }] where fx is 0..1 across the plot, fy 0..1 from top.
    riskMap({ eyebrow: eb, headline: hl, cats, zones, dots, xLabel = 'AUTONOMY  (AGENCY)', yLabel = 'DATA SENSITIVITY', source: src, notes }) {
      const c = newSlide('light'); const g = api.graphics(c);
      if (eb) c.eyebrow(eb);
      if (hl) c.headline(hl, { x: MX, y: 1.0, w: 11.6, h: 0.8, fontSize: 28 });
      const RE = W - MX, px = 2.2, py = 2.0, pw = RE - px, ph = 3.85, cw = pw / cats.length;
      const X = i => px + i * cw, Y = f => py + f * ph;
      c.shape(p.ShapeType.rect, { x: px, y: py, w: pw, h: ph, fill: { color: C.bgAlt }, line: { type: 'none' } });
      (zones.med || []).forEach(([col, a, b]) => c.shape(p.ShapeType.rect, { x: X(col), y: Y(a), w: cw, h: (b - a) * ph, fill: { color: C.blueSoft }, line: { type: 'none' } }));
      (zones.high || []).forEach(([col, a, b]) => c.shape(p.ShapeType.rect, { x: X(col), y: Y(a), w: cw, h: (b - a) * ph, fill: { color: 'C2D6FF' }, line: { type: 'none' } }));
      // stepped boundary along the high zone's lower edge
      (zones.high || []).forEach(([col, a, b], i, arr) => {
        g.seg(X(col), Y(b), X(col + 1), Y(b), C.blue, 1.75, false);
        const prev = arr[i - 1];
        g.seg(X(col), Y(prev ? prev[2] : a), X(col), Y(b), C.blue, 1.75, false);
      });
      c.shape(p.ShapeType.rect, { x: px, y: py, w: pw, h: ph, fill: { type: 'none' }, line: { color: C.line, width: 1 } });
      g.axisV(px - 0.3, py, ph);
      g.axisLabel(yLabel, px - 2.0, py + ph / 2 - 0.2, 2.4, { rotate: 270 });
      c.tx('HIGH', { x: px - 0.95, y: py - 0.05, w: 0.55, h: 0.3, fontFace: F.mono, fontSize: 9, color: C.muted, align: 'right' });
      c.tx('LOW', { x: px - 0.95, y: py + ph - 0.25, w: 0.55, h: 0.3, fontFace: F.mono, fontSize: 9, color: C.muted, align: 'right' });
      cats.forEach((t, i) => c.tx(t, { x: X(i), y: py + ph + 0.05, w: cw, h: 0.3, fontFace: F.sans, fontSize: 12, color: C.soft, align: 'center' }));
      g.axisH(px, py + ph + 0.4, pw);
      g.axisLabel(xLabel, px, py + ph + 0.47, pw);
      c.tx('LOW', { x: px, y: py + ph + 0.47, w: 1, h: 0.3, fontFace: F.mono, fontSize: 9, color: C.muted });
      c.tx('HIGH', { x: px + pw - 1, y: py + ph + 0.47, w: 1, h: 0.3, fontFace: F.mono, fontSize: 9, color: C.muted, align: 'right' });
      (dots || []).forEach(d => {
        const cx = px + d.fx * pw, cy = Y(d.fy), r = 0.19;
        c.shape(p.ShapeType.ellipse, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, fill: { color: d.color }, line: { color: 'FFFFFF', width: 1.5 } });
        c.tx(d.label, { x: cx + 0.27, y: cy - 0.18, w: 2.2, h: 0.36, fontFace: F.sans, fontSize: 13, bold: true, color: C.ink, valign: 'middle' });
      });
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Additive control matrix: 4 columns escalating left->right, a blue "+" band, a dark always-on baseline, both axes.
    // cols: [{ title, theme, items: [] }]  baseline: array of runs (use D.run) or a string.
    matrix({ eyebrow: eb, headline: hl, cols, baseline, xLabel = 'AUTONOMY  (AGENCY)', yLabel = 'DATA SENSITIVITY', source: src, notes }) {
      const c = newSlide('light'); const g = api.graphics(c);
      if (eb) c.eyebrow(eb);
      if (hl) c.headline(hl, { x: MX, y: 0.95, w: 11.8, h: 0.75, fontSize: 26 });
      const RE = W - MX, AX = 1.6, gx = 0.35, n = cols.length, colW = (RE - AX - (n - 1) * gx) / n;
      const yHdr = 1.85, yBand = 2.3, bandH = 0.55, yBul = 3.0, yBase = 5.5, baseH = 0.55;
      g.axisV(AX - 0.35, yHdr, yBase + baseH - yHdr);
      g.axisLabel(yLabel, AX - 2.15, (yHdr + yBase + baseH) / 2 - 0.2, 2.4, { rotate: 270, fontSize: 9.5 });
      c.tx('HIGH', { x: AX - 1.0, y: yHdr - 0.05, w: 0.55, h: 0.3, fontFace: F.mono, fontSize: 9, color: C.muted, align: 'right' });
      c.tx('LOW', { x: AX - 1.0, y: yBase + baseH - 0.25, w: 0.55, h: 0.3, fontFace: F.mono, fontSize: 9, color: C.muted, align: 'right' });
      g.axisH(AX, yBase + baseH + 0.18, RE - AX);
      g.axisLabel(xLabel, AX, yBase + baseH + 0.26, RE - AX, { fontSize: 9.5 });
      c.tx('LOW', { x: AX, y: yBase + baseH + 0.26, w: 1, h: 0.3, fontFace: F.mono, fontSize: 9, color: C.muted });
      c.tx('HIGH', { x: RE - 1, y: yBase + baseH + 0.26, w: 1, h: 0.3, fontFace: F.mono, fontSize: 9, color: C.muted, align: 'right' });
      cols.forEach((col, i) => c.tx(col.title, { x: AX + i * (colW + gx), y: yHdr, w: colW, h: 0.4, fontFace: F.serif, fontSize: 16, color: C.ink, align: 'center' }));
      c.shape(p.ShapeType.rect, { x: AX, y: yBand, w: RE - AX, h: bandH, fill: { color: C.blue }, line: { type: 'none' } });
      cols.forEach((col, i) => c.tx(col.theme, { x: AX + i * (colW + gx), y: yBand, w: colW, h: bandH, fontFace: F.sans, fontSize: 13, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' }));
      for (let i = 0; i < n - 1; i++) c.tx('+', { x: AX + (i + 1) * (colW + gx) - gx - 0.15, y: yBand, w: gx + 0.3, h: bandH, fontFace: F.sans, fontSize: 24, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
      cols.forEach((col, i) => {
        const runs = col.items.map(it => ({ text: it, options: { bullet: { code: '2022', indent: 13 }, breakLine: true, color: C.ink } }));
        c.s.addText(runs, { isTextBox: true, x: AX + i * (colW + gx) + 0.05, y: yBul, w: colW - 0.1, h: yBase - yBul - 0.1, fontFace: F.sans, fontSize: 12.5, color: C.ink, lineSpacingMultiple: 1.05, paraSpaceAfter: 6, valign: 'top' });
      });
      c.shape(p.ShapeType.rect, { x: AX, y: yBase, w: RE - AX, h: baseH, fill: { color: C.dark }, line: { type: 'none' } });
      c.s.addText(baseline, { isTextBox: true, margin: 0, x: AX, y: yBase, w: RE - AX, h: baseH, fontFace: F.sans, fontSize: 14, color: C.inkDark, align: 'center', valign: 'middle' });
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    // Temple: blue roof, entablature, dark pillars with blue capitals/bases, blue foundation, optional right callouts.
    // roof: { title, sub }  pillars: [7 strings]  base: { muted, bold }  callouts: [3 strings]
    temple({ eyebrow: eb, headline: hl, roof, pillars, base, callouts = [], source: src, notes }) {
      const c = newSlide('light');
      if (eb) c.eyebrow(eb);
      if (hl) c.headline(hl, { x: MX, y: 0.95, w: 11.6, h: 0.7, fontSize: 26 });
      const RE = W - MX, TX0 = MX, TW = callouts.length ? 9.5 : W - 2 * MX, TR = TX0 + TW, roofY = 1.75, roofH = 1.0;
      c.shape(p.ShapeType.triangle, { x: TX0, y: roofY, w: TW, h: roofH, fill: { color: C.blue }, line: { type: 'none' } });
      c.s.addText([api.run(roof.title, true, 'FFFFFF'), api.run('   ' + (roof.sub || ''), false, 'D8E6FF')],
        { isTextBox: true, margin: 0, x: TX0 + 2.2, y: roofY + 0.5, w: TW - 4.4, h: 0.45, fontFace: F.sans, fontSize: 13, align: 'center', valign: 'middle' });
      c.shape(p.ShapeType.rect, { x: TX0, y: roofY + roofH + 0.04, w: TW, h: 0.16, fill: { color: C.blueDark }, line: { type: 'none' } });
      const n = pillars.length, gx = 0.14, pw = (TW - (n - 1) * gx) / n, capY = 3.05, shaftY = capY + 0.14, shaftH = 2.55, baseY = shaftY + shaftH;
      pillars.forEach((t, i) => {
        const x = TX0 + i * (pw + gx);
        c.shape(p.ShapeType.rect, { x: x - 0.05, y: capY, w: pw + 0.1, h: 0.14, fill: { color: C.blue }, line: { type: 'none' } });
        c.shape(p.ShapeType.rect, { x, y: shaftY, w: pw, h: shaftH, fill: { color: C.dark }, line: { type: 'none' } });
        c.shape(p.ShapeType.rect, { x: x - 0.05, y: baseY, w: pw + 0.1, h: 0.14, fill: { color: C.blue }, line: { type: 'none' } });
        c.tx(t, { x: x + 0.08, y: shaftY + 0.1, w: pw - 0.16, h: shaftH - 0.2, fontFace: F.sans, fontSize: 10, color: C.inkDark, align: 'center', valign: 'middle', lineSpacingMultiple: 1.1 });
      });
      c.shape(p.ShapeType.rect, { x: TX0, y: baseY + 0.22, w: TW, h: 0.5, fill: { color: C.blue }, line: { type: 'none' } });
      c.s.addText([api.run((base.muted || '') + ' ', false, 'D8E6FF'), api.run(base.bold || '', true, 'FFFFFF')],
        { isTextBox: true, margin: 0, x: TX0, y: baseY + 0.22, w: TW, h: 0.5, fontFace: F.sans, fontSize: 13, align: 'center', valign: 'middle', charSpacing: 1 });
      const ys = [roofY + 0.4, shaftY + shaftH / 2 - 0.35, baseY + 0.2];
      callouts.forEach((t, i) => {
        const y = ys[i] ?? (shaftY + i * 1.2);
        c.shape(p.ShapeType.ellipse, { x: TR + 0.12, y: y + 0.12, w: 0.1, h: 0.1, fill: { color: C.blue }, line: { type: 'none' } });
        c.hairline(TR + 0.22, y + 0.17, 0.35, C.line, 1);
        c.tx(t, { x: TR + 0.62, y, w: RE - (TR + 0.62), h: 1.0, fontFace: F.mono, fontSize: 9.5, color: C.muted, valign: 'top', lineSpacingMultiple: 1.25 });
      });
      if (src) c.source(src);
      c.pageMark(); c.notes(notes);
      return c;
    },

    async save(file) { await p.writeFile({ fileName: file }); return file; },
  };

  return api;
}

module.exports = { createDeck, C, F, W, H, MX };
