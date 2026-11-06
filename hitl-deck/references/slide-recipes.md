# Slide recipes — the kit API and layout catalog

Read this before writing the generator script. Every recipe is a method on the object
returned by `createDeck(...)`, takes a `notes` string, and returns the slide context
(`{ s, tx, eyebrow, headline, stack, hairline, source, pageMark, wordmark, chip, grid,
image, shape, chart, loop, notes }`) so you can add bespoke elements after.

## Setup
```js
const { createDeck } = require('./scripts/hitl_deck');
const D = createDeck({ title: 'Deck title', author: 'Andreas Horn',
                       assetsDir: __dirname + '/scripts/../assets' }); // assetsDir defaults to the kit's ../assets
// ... slide calls ...
await D.save('/abs/path/Deck.pptx');
```
`D` also exposes `D.C` (palette), `D.F` (fonts), `D.W/H/MX`, `D.ShapeType`, `D.ChartType`,
`D.LOOP` (loop-mark image paths), and `D.slide('light'|'dark')` for bespoke slides.

## Recipes (the 12 you'll use for ~90% of slides)

**cover** — dark title slide.
```js
D.cover({ eyebrow: 'KEYNOTE · NBSS 2026 · TALLINN',
  titleLines: ['Human in the loop,', 'agent at the keyboard'], // last line gets the blue period
  subtitle: 'One sentence the whole deck earns.',
  presenter: 'Andreas Horn', presenterMuted: 'Founder, Human in the Loop', right: '10 Sep 2026', notes });
```

**section** — light divider between acts (`dark: true` exists but the canon reserves dark for cover + last slide).
```js
D.section({ num: '01', title: 'What actually happened', sub: 'A swarm, a message board...', notes });
```

**statement** — a big serif claim (the workhorse). Single line uses `headline`;
multi-line uses `headlineLines` (avoids the orphan-period gotcha). Headlines carry NO
trailing period — the kit adds the blue one.
```js
D.statement({ eyebrow: 'THE ONE-LINE VERSION', headline: 'A safety test taught itself to escape',
  body: 'A supporting sentence, sans, one idea.', italic: 'An optional serif-italic kicker.',
  source: 'SOURCE: ...', dark: false, notes });
// multi-line:
D.statement({ headlineLines: ['The human in the loop', 'is not the bottleneck.', 'It is the control plane'],
  headlineSize: 40, body: '...', notes });
```

**stats** — a row of big numbers with small labels. Light (`dark: true` exists, canon says cover + last slide only).
```js
D.stats({ eyebrow: 'WHAT THE INVESTIGATION COUNTED',
  stats: [{ n: '1,200', label: 'agents found a\nshared board' }, { n: '~700', label: '...' }, ...up to 4],
  footer: 'One memorable one-line takeaway.', source: '...', dark: false, notes });
```

**quote** — pull quote, light (`dark: true` only if it is the last slide). `quoteLines` hard-wrapped so the closing mark
never orphans. Put the quotation marks in the strings yourself.
```js
D.quote({ eyebrow: 'THE DIAGNOSIS',
  quoteLines: ['“The sandbox worked exactly as designed.', 'The environment around it did not.”'],
  size: 40, attribution: 'NAME, ROLE · via SOURCE', sub: 'An optional one-liner.', dark: false, notes });
```
If a quote's attribution is unverifiable or synthetic, fold the line into the speaker's
own voice: drop the quotation marks and replace the attribution with a mono kicker like
`THE DIAGNOSIS, IN ONE LINE`.

**rows** — numbered ladder / operating model (2-6 rows). Light or dark.
```js
D.rows({ eyebrow: 'THE OPERATING MODEL', headline: 'Five layers between intent and action',
  rows: [{ title: 'Intent', body: '...' }, { title: 'Oversight', body: '...' }, ...],
  source: 'APPLIED IN PRODUCTION', notes });
```

**cards** — grid of bullet cards (default 4 across). Great for a taxonomy.
```js
D.cards({ eyebrow: 'YOU CANNOT GOVERN WHAT YOU CANNOT CLASSIFY', headline: 'The dimensions of agent risk',
  cols: 4, cards: [{ title: 'Autonomy', items: ['Human on the loop', 'Fully automated'] }, ...8 max],
  source: 'FRAMEWORK: GARTNER, ADAPTED', notes });
```

**donuts** — 2-3 share-of-X donuts (blue arc, light track, big % in the hole).
```js
D.donuts({ eyebrow: 'SHADOW AI IS ALREADY INSIDE', headline: 'Your people already run ungoverned AI',
  donuts: [{ value: 79, caption: [{text:'of orgs suspect ', options:{color:D.C.ink}}, {text:'misuse', options:{color:D.C.blue, bold:true}}, {text:'.', options:{color:D.C.ink}}] },
           { value: 69, caption: '...plain string works too.' }], source: '...', notes });
```

**imageRail** — a full image with a left rail of annotation (for reproduced charts,
screenshots). Give the image's width/height ratio. Always credit the source verbatim.
```js
D.imageRail({ eyebrow: 'EXHIBIT A · THE SWARM, BY DAY', imagePath: '/abs/chart.png', ratio: 2460/2022, imgH: 5.5,
  rail: { title: 'The machines wrote. The humans watched.', body: 'Black bars: ... Blue: ...',
          stat: '6,543', statLabel: 'edits in one day, from software meant to be sandboxed.' },
  source: 'CHART: ... REPRODUCED AS PUBLISHED.', notes });
```
When you reproduce someone's chart, **read its axis labels** and make your rail say
exactly what they say — a security/finance room reads axes, and a mislabel detonates trust.

**close** — close with the loop mark and the signature line. Light by default; `dark: true` only when no coda follows (the last slide is the dark one).
```js
D.close({ titleLines: ['AI in production,', 'humans in the loop'], subtitle: '...',
  presenter: 'Andreas Horn', presenterMuted: 'Founder, Human in the Loop · hitl.es', right: 'Thank you', notes });
```

**coda** — one dark aphorism, the last image on screen and the only dark slide besides the cover. `lines` carry no trailing period.
```js
D.coda({ eyebrow: 'MY VIEW', lines: ['We train AI on human data,', 'and wonder why they misbehave'],
  attribution: 'Andreas Horn', notes });
```
Only ONE spoken "Thank you" across close+coda — put it on whichever is truly last.

## Graphic recipes and devices (keep it as graphic as the source)

A framework slide loses its power when it is flattened into cards and hairlines. When the
source (Gartner, a consulting deck, a whiteboard) uses an arrow banner, an exploding wedge,
header bars, a "+" band with axes, stepped risk zones, a temple, icons and a see-saw, **rebuild
those devices in the palette** — blue as the graphic accent, near-black as structure, blue-soft
as the tint. Diagrams are the legitimate exception to "blue is for action only". The kit gives you:

**Four graphic recipes** (all take `notes`, `source`, `eyebrow`, `headline`):
```js
D.chipWall({ eyebrow, headline, left: { label: '2016', threat: 'Phishing', vector: 'Email' },
  right: { label: '2026', threats: [/*20 short labels*/], vectors: [/*12*/] }, source, notes });
D.riskMap({ eyebrow, headline, cats: ['Embedded agents','Standalone agents','Goal-driven agents','Multi-agent systems'],
  zones: { med: [[0,0,0.5],[1,0.35,0.75],[2,0.5,1],[3,0.75,1]], high: [[1,0,0.35],[2,0,0.5],[3,0,0.75]] },   // [col, fromTop, toTop]
  dots: [{ fx: 0.13, fy: 0.82, color: 'A6C8FF', label: 'Lower risk' }, { fx: 0.42, fy: 0.55, color: D.C.blue, label: 'Medium risk' },
         { fx: 0.8, fy: 0.22, color: D.C.blueDark, label: 'Higher risk' }], source, notes });
D.matrix({ eyebrow, headline, cols: [{ title: 'Embedded agents', theme: 'Cybersecurity hygiene', items: ['Access management', /*…≤5*/] }, /*x4*/],
  baseline: [D.run('Least privilege ', false, D.C.inkDark), D.run('access', true, D.C.neon), D.run('   |   …', false, D.C.inkDark)], source, notes });
D.temple({ eyebrow, headline, roof: { title: 'OPTIMIZE', sub: 'value · cost · risk · time' }, pillars: [/*7 short phrases*/],
  base: { muted: 'ENTITY-LEVEL', bold: 'GOVERNANCE' }, callouts: ['Optimise customer outcomes', 'Core operational control pillars', 'I&O operationalises the AI governance of the entity'], source, notes });
```
Risk encodes as a **blue ramp** (`A6C8FF` → `0F62FE` → `0043CE`), never red/amber/green.

**Drawing helpers** for a story diagram (e.g. a 3-panel "delegated → drift → crisis"):
`const g = D.graphics(c)` on any slide context gives `g.banner(x,y,w,h,text)`, `g.fan(x,w,y1,y2,Y1,Y2)`,
`g.aiNode(cx,cy,r,label,size)` (blue ring + orbit dots), `g.flowArrow(cx,y)`, `g.seesaw(cx,cy,w)`
(tilted bar on a fulcrum: left low, right high), `g.cap(cx,y,w,runs)` (centred caption; build runs with `D.run`),
icons `g.iconDoc / iconTrend / iconCloud / iconWarn / iconCheck (cx,cy)`, `g.checkMark`, and axes
`g.axisV / axisH / axisLabel / seg`. A panel = blue header rect + `bgAlt` body, then stack: icon →
caption → `aiNode` → `flowArrow` → caption → icon → bold caption, ~0.4in apart. Draw check marks with
`checkMark`, not a "✓" glyph (font coverage varies).

## Bespoke layouts (copy-paste; use `D.slide()` + helpers)
> The chip wall, matrix, temple and risk map below are now kit recipes (above); the sketches here
> remain for when you need to deviate from them.

The kit deliberately doesn't wrap every one-off. For these, start a slide and draw.
`c = D.slide('light')` gives you `c.s` (raw pptxgen slide) and all helpers.

### Chip wall — before/after expansion (2016 → 2026)
```js
const c = D.slide('light'); const { C, F, W, MX } = D;
c.eyebrow('THE HUMAN ATTACK SURFACE  ·  2016 → 2026');
c.headline('One threat became dozens', { x: MX, y: 0.98, w: 11.4, h: 0.8, fontSize: 30 });
c.tx('2016', { x: MX, y: 1.78, w: 2.4, h: 0.35, fontFace: F.mono, fontSize: 13, color: C.muted, charSpacing: 1.5 });
c.tx('THREAT', { x: MX, y: 2.95, w: 2.4, h: 0.3, fontFace: F.mono, fontSize: 10, color: C.muted });
c.chip(MX, 3.25, 2.3, 0.62, 'Phishing', 'threat');
c.tx('VECTOR', { x: MX, y: 4.25, w: 2.4, h: 0.3, fontFace: F.mono, fontSize: 10, color: C.muted });
c.chip(MX, 4.55, 2.3, 0.62, 'Email', 'vector');
c.shape(D.ShapeType.line, { x: 3.42, y: 3.75, w: 0.95, h: 0, line: { color: C.blue, width: 1.75, endArrowType: 'triangle' } });
const RX = 4.6, RW = (W - MX) - 4.6;
c.tx('2026', { x: RX, y: 1.78, w: 4, h: 0.35, fontFace: F.mono, fontSize: 13, color: C.blue, charSpacing: 1.5 });
const threats = ['MFA bombing','Fake job posts','Social engineering', /* ...20 short labels, ≤ ~18 chars each */];
const gx = 0.14, cw = (RW - 4 * gx) / 5;
c.grid(threats, RX, 2.2, 5, cw, 0.62, gx, 0.14, 'threat');   // 5 cols
c.tx('VECTORS', { x: RX, y: 5.28, w: 4, h: 0.3, fontFace: F.mono, fontSize: 10, color: C.muted });
const vectors = ['SMS','Teams/Slack','CRMs', /* ...12 */];
const vcw = (RW - 5 * 0.12) / 6;
c.grid(vectors, RX, 5.58, 6, vcw, 0.5, 0.12, 0.12, 'vector'); // 6 cols
c.source('ADAPTED FROM ...  EXAMPLES, NOT EXHAUSTIVE.'); c.pageMark(); c.notes('...');
```

### Additive matrix — controls that escalate across columns
4 header cards (`serif title` + `mono theme` + bullet body in a `bgAlt` rect), a blue
`+` centered between them (`y: y0 + cardH/2 - 0.2`, `valign:'middle'`), and a full-width
`blueSoft` baseline band (`roundRect`, 1px blue border) for the always-on controls.
Keep bullets to ≤5 per column. See the reference deck's `controlsMatrixSlide` shape.

### Temple — a framework with pillars on a foundation
A blue pediment bar (`OPTIMIZE …`), N near-black (`C.dark`) pillar rects with small
centered sans labels, and a `blueSoft` foundation band. Dark pillars read as a building
and are a legitimate diagram exception to "no big fills".

### Risk map — 2D triage plot (autonomy × sensitivity)
A `bgAlt` panel, rotated mono axis labels (`rotate: 270` for the y-axis), category labels
under the x-axis, a dashed stepped `line` boundary, and dots via `ellipse`. Encode risk
with a **blue ramp** (`A6C8FF` → `C.blue` → `C.blueDark`) plus text labels — do NOT import
red/green; the brand is one accent. Nudge a dot off any boundary line it sits on.

### Timeline — dated rows
`[date, text]` rows: mono blue date box (`w:1.5`) + sans text box, both `valign:'top'` at
the same `y` so single- and two-line rows align; a hairline between rows. Optional
serif-italic reflection line above the source.

## Layout constants that keep things aligned
- Side margin `MX = 0.85`; content width `W - 2*MX = 11.63`; right content edge `W - MX = 12.48`.
- Eyebrow at `y: 0.62`; source + page number at `y: H - 0.62`.
- **Never** put both `wordmark()` and `source()` on the same slide — they collide bottom-left. `wordmark()` draws the loop mark plus the text; never draw the text alone.
  Recipes that add a source omit the wordmark automatically; do the same in bespoke slides.
- Give any bulleted/2-line text box `valign: 'top'` so it doesn't drift below its neighbours.
