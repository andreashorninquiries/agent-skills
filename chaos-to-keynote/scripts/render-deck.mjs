#!/usr/bin/env node
// chaos-to-keynote renderer
// Usage: node render-deck.mjs <deck.html> [--out <dir>] [--png] [--pdf] [--handout] [--all]
//   --png      one 1280x720 PNG per slide into <out>/slides/NN.png   (the agent looks at these)
//   --pdf      <out>/<name>.pdf, one 16:9 page per slide, no notes     (what you send around)
//   --handout  <out>/<name>-notes.pdf, A4 portrait, slide + notes     (what you read in the taxi)
//   --all      all three. Default when no flag is given.
// Output dir defaults to the deck's folder.

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const deckPath = args.find(a => !a.startsWith('--'));
if (!deckPath) { console.error('usage: node render-deck.mjs <deck.html> [--out dir] [--png] [--pdf] [--handout]'); process.exit(2); }
const outFlag = args.indexOf('--out');
const outDir = resolve(outFlag > -1 ? args[outFlag + 1] : dirname(resolve(deckPath)));
const name = basename(deckPath).replace(/\.html?$/i, '');
const all = args.includes('--all') || !args.some(a => ['--png', '--pdf', '--handout'].includes(a));
const doPng = all || args.includes('--png');
const doPdf = all || args.includes('--pdf');
const doHandout = all || args.includes('--handout');
const url = pathToFileURL(resolve(deckPath)).href;

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const results = [];

if (doPng) {
  const dir = join(outDir, 'slides');
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.goto(url);
  await page.evaluate(() => document.body.classList.add('quiet'));
  const total = await page.evaluate(() => document.querySelectorAll('.slide').length);
  for (let i = 0; i < total; i++) {
    await page.evaluate(n => { window.c2k.show(n); window.c2k.quiet(); }, i);
    await page.waitForTimeout(60);
    const file = join(dir, String(i + 1).padStart(2, '0') + '.png');
    await page.screenshot({ path: file });
  }
  await page.close();
  results.push(`${total} PNGs  →  ${dir}/`);
}

if (doPdf) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url);
  await page.emulateMedia({ media: 'print' });
  const file = join(outDir, name + '.pdf');
  await page.pdf({ path: file, width: '1280px', height: '720px', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await page.close();
  results.push(`slides PDF  →  ${file}`);
}

if (doHandout) {
  const page = await browser.newPage({ viewport: { width: 900, height: 1200 } });
  await page.goto(url + '?handout');
  await page.emulateMedia({ media: 'print' });
  await page.waitForTimeout(100);
  const file = join(outDir, name + '-notes.pdf');
  await page.pdf({ path: file, format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await page.close();
  results.push(`notes handout PDF  →  ${file}`);
}

await browser.close();
console.log(results.join('\n'));
