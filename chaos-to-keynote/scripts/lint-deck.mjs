#!/usr/bin/env node
// chaos-to-keynote deck lint
// Usage: node lint-deck.mjs <deck.html> [--goals <2026-goals.md>] [--json]
// Exit 0 = pass, 1 = failures. Warnings never fail the build.
//
// Checks (the spec, made mechanical):
//   structure   first slide is title, second is agenda, last is taxi, ≥1 content slide
//   one-idea    content slides carry exactly one h2.idea, ≤3 claims, headline ≤ 110 chars
//   goals       every idea/number/ask slide has data-goal, and it matches a goal in the goals file verbatim
//   evidence    every .claim ends with an .evidence span; no "[number?]" placeholders left
//   words       no banned superlatives anywhere in slide text
//   accent      ≤1 element with class "accent" per slide, none on the ask slide
//   notes       every slide has notes with the four rows: Say / Don't say / CFO asks / Answer, each non-empty
//   chrome      no hand-written .horizon or .foot (the template injects them)
//   dashes      no em dash or en dash anywhere (house rule)

import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const deckPath = args.find(a => !a.startsWith('--'));
if (!deckPath) { console.error('usage: node lint-deck.mjs <deck.html> [--goals file] [--json]'); process.exit(2); }
const goalsFlag = args.indexOf('--goals');
const goalsPath = goalsFlag > -1 ? args[goalsFlag + 1] : `${process.env.HOME}/Desktop/2026-goals.md`;
const asJson = args.includes('--json');

const banned = readFileSync(resolve(here, '../reference/banned-words.txt'), 'utf8')
  .split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));

let goals = [];
if (existsSync(goalsPath)) {
  goals = readFileSync(goalsPath, 'utf8').split('\n')
    .filter(l => /^\s*[-*]\s+/.test(l))
    .map(l => l.replace(/^\s*[-*]\s+/, '').replace(/\*\*/g, '').trim())
    .filter(Boolean);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(resolve(deckPath)).href);
const data = await page.evaluate(() => {
  const slides = Array.from(document.querySelectorAll('.slide'));
  const txt = el => (el ? el.textContent : '').replace(/\s+/g, ' ').trim();
  return {
    title: document.title,
    slides: slides.map((s, k) => {
      const notes = s.querySelector('.notes');
      const dts = notes ? Array.from(notes.querySelectorAll('dt')).map(d => txt(d)) : [];
      const dds = notes ? Array.from(notes.querySelectorAll('dd')).map(d => txt(d)) : [];
      const bodyClone = s.cloneNode(true);
      bodyClone.querySelectorAll('.notes,.horizon,.foot').forEach(n => n.remove());
      return {
        n: k + 1,
        type: s.dataset.type || '(none)',
        goal: s.dataset.goal || '',
        headline: txt(s.querySelector('h1.thesis, h2.idea')),
        ideas: s.querySelectorAll('h2.idea, h1.thesis').length,
        claims: Array.from(s.querySelectorAll('.claim')).map(c => ({ text: txt(c), hasEvidence: !!c.querySelector('.evidence'), evidence: txt(c.querySelector('.evidence')) })),
        accents: s.querySelectorAll('.accent').length,
        text: txt(bodyClone),
        notesText: txt(notes),
        dts, dds,
        handChrome: !!s.querySelector('.horizon[data-hand], .foot[data-hand]'),
      };
    }),
    rawHasChrome: /class="(horizon|foot)"/.test(document.documentElement.outerHTML.split('<script')[0]),
  };
});
await browser.close();

const src = readFileSync(resolve(deckPath), 'utf8');
const fails = [], warns = [];
const F = (n, m) => fails.push({ slide: n, msg: m });
const W = (n, m) => warns.push({ slide: n, msg: m });

const S = data.slides;
if (!S.length) F(0, 'no slides found');
if (S[0]?.type !== 'title') F(1, 'first slide must be data-type="title"');
if (S[1]?.type !== 'agenda') F(2, 'second slide must be data-type="agenda"');
if (S.at(-1)?.type !== 'taxi') F(S.length, 'last slide must be data-type="taxi" (Ideas from the taxi)');
const content = S.filter(s => ['idea', 'number', 'ask'].includes(s.type));
if (content.length < 1) F(0, 'no content slides (idea/number/ask)');
if (S.filter(s => s.type === 'taxi').length > 1) F(0, 'more than one taxi slide');
if (S.filter(s => s.type === 'ask').length > 1) W(0, 'more than one ask slide; a CFO deck earns one decision');
if (/class="(horizon|foot)"/.test(src)) F(0, 'hand-written .horizon or .foot found; the template injects chrome, remove them');
if (/[—–]/.test(src)) F(0, 'em dash or en dash found in file (house rule: none)');
if (data.title === 'Deck title' || !data.title.trim()) F(0, '<title> still says "Deck title"');
if (/Head of AIOps|IBM\b/.test(S[0]?.text || '')) F(1, 'title slide still carries the IBM presenter line');

const bannedRe = banned.map(b => new RegExp(`(^|[^\\w-])${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\w-])`, 'i'));

for (const s of S) {
  const isContent = ['idea', 'number', 'ask'].includes(s.type);
  if (isContent) {
    if (s.ideas !== 1) F(s.n, `content slide must have exactly one headline (found ${s.ideas})`);
    if (s.headline.length > 110) W(s.n, `headline is ${s.headline.length} chars; aim for one sentence under 110`);
    if (s.claims.length > 3) F(s.n, `${s.claims.length} claims; max 3 per slide, split the idea`);
    if (s.claims.length === 0 && s.type !== 'number') W(s.n, 'no supporting claim; a bare headline needs one supported line');
    if (!s.goal) F(s.n, 'missing data-goal');
    else if (goals.length && !goals.some(g => g === s.goal || g.startsWith(s.goal) || s.goal.startsWith(g.split(':')[0]))) {
      F(s.n, `data-goal "${s.goal}" not found verbatim in ${goalsPath}`);
    }
    for (const c of s.claims) {
      if (!c.hasEvidence) F(s.n, `claim without evidence: "${c.text.slice(0, 60)}"`);
      else if (c.evidence.length < 6) F(s.n, `evidence too thin: "${c.evidence}"`);
    }
    if (/\[number\?\]|\[source\?\]|\[\?\]/.test(s.text)) F(s.n, 'placeholder [number?] / [source?] left on slide; resolve or move to taxi');
  }
  if (s.accents > 1) F(s.n, `${s.accents} accent elements; max one per slide`);
  if (s.type === 'ask' && s.accents > 0) W(s.n, 'accent on the ask slide; the number should carry it, not colour');
  if (s.type === 'title' && s.accents > 0) W(s.n, 'accent on the title slide; keep it quiet');

  // notes
  const want = ['Say', "Don't say", 'CFO asks', 'Answer'];
  if (!s.notesText) F(s.n, 'no speaker notes');
  else {
    want.forEach((w, k) => {
      if (s.dts[k] !== w) F(s.n, `notes row ${k + 1} must be "${w}" (found "${s.dts[k] || ''}")`);
      if (!s.dds[k] || s.dds[k].length < 8) F(s.n, `notes row "${w}" is empty or too short`);
    });
    const say = s.dds[0] || '';
    const words = say.split(/\s+/).length;
    if (words > 90) W(s.n, `"Say" is ${words} words; 30 seconds is about 75`);
    if (s.type !== 'taxi' && s.type !== 'agenda' && s.dds[2] && !/\?/.test(s.dds[2])) W(s.n, '"CFO asks" should be a question');
  }

  // words
  const scope = s.text + ' ' + s.notesText;
  for (let k = 0; k < banned.length; k++) {
    if (bannedRe[k].test(scope)) F(s.n, `banned word "${banned[k]}"`);
  }
  if (s.type === 'taxi' && (s.goal)) W(s.n, 'taxi slide has a data-goal; taxi ideas map to no goal by definition');
}

if (!existsSync(goalsPath)) W(0, `goals file not found at ${goalsPath}; goal tags not verified`);
else if (!goals.length) W(0, `goals file has no bullet goals; goal tags not verified`);

const joke = (src.match(/data-joke/g) || []).length;
if (joke > 1) F(0, `${joke} slides marked data-joke; one understated joke per deck, maximum`);

const out = { deck: resolve(deckPath), slides: S.length, contentSlides: content.length, fails, warns };
if (asJson) console.log(JSON.stringify(out, null, 2));
else {
  console.log(`chaos-to-keynote lint  ·  ${out.deck}\n${S.length} slides (${content.length} content)\n`);
  for (const f of fails) console.log(`  FAIL  slide ${String(f.slide).padStart(2)}  ${f.msg}`);
  for (const w of warns) console.log(`  warn  slide ${String(w.slide).padStart(2)}  ${w.msg}`);
  console.log(`\n${fails.length ? fails.length + ' failure(s)' : 'PASS'}${warns.length ? ', ' + warns.length + ' warning(s)' : ''}`);
}
process.exit(fails.length ? 1 : 0);
