const pptxgen = require('pptxgenjs');

const INK='101619', INK2='47545C', INK3='7B8891';
const ACC='BF4E18', BLUE='1F5A83', RULE='C7D0D5', TINT='F3F6F7';
const PANEL='0C1215', PANEL_INK='DDE6E9', PANEL_DIM='7C8A92', GO='6FBF8F', NO='E8825A';

const SANS='Calibri', HEAD='Arial', MONO='Courier New';

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';                 // 13.333 x 7.5
const s = pres.addSlide();

const L=0.5, R=12.833, W=R-L;

/* ---------------- header ---------------- */
s.addText([{text:'HANDS-ON TRAINING  ·  PROPOSAL', options:{color:ACC}}],
  {x:L, y:0.34, w:6, h:0.18, fontFace:MONO, fontSize:8.5, charSpacing:1.6, bold:true, margin:0, isTextBox:true});
s.addText('UT SOFTWARE GROUP  ·  EDDYFI TECHNOLOGIES',
  {x:R-6, y:0.34, w:6, h:0.18, fontFace:MONO, fontSize:8.5, charSpacing:1.6, color:INK3, align:'right', margin:0, isTextBox:true});

s.addText([
  {text:'Conformant is ', options:{color:INK}},
  {text:'not', options:{color:ACC}},
  {text:' correct', options:{color:INK}},
], {x:L, y:0.56, w:W, h:0.62, fontFace:HEAD, fontSize:38, bold:true, margin:0, isTextBox:true});

s.addText([
  {text:'Two 2-hour sessions on spec-driven development, built on your own case: ', options:{color:INK2}},
  {text:'exporting an UltraVision phased-array acquisition to the ONDE open format.', options:{color:INK, bold:true}},
  {text:' Nothing about it is algorithmically hard — which is exactly why it exposes where working with coding agents breaks.', options:{color:INK2}},
], {x:L, y:1.20, w:11.6, h:0.44, fontFace:SANS, fontSize:11, lineSpacingMultiple:1.15, margin:0, isTextBox:true});

s.addShape(pres.ShapeType.line, {x:L, y:1.70, w:W, h:0, line:{color:RULE, width:0.75}});

/* ---------------- track ---------------- */
const C1=L, CW=5.22, GX=5.82, GW=1.70, C2=7.62;
const TRACK_TOP=1.84;

s.addShape(pres.ShapeType.rect, {x:GX, y:TRACK_TOP-0.06, w:GW, h:3.22, fill:{color:TINT}, line:{color:TINT}});

function sessionHeader(x, tag, name, tint, y) {
  s.addText(tag, {x:x, y:y+0.10, w:0.95, h:0.2, fontFace:MONO, fontSize:8.5, bold:true,
                  charSpacing:1.4, color:tint, margin:0, isTextBox:true});
  s.addText(name, {x:x+0.98, y:y-0.02, w:3.1, h:0.36, fontFace:HEAD, fontSize:21, bold:true,
                   color:INK, margin:0, isTextBox:true});
  s.addText('120 min', {x:x+CW-1.3, y:y+0.10, w:1.3, h:0.2, fontFace:MONO, fontSize:9,
                        color:INK3, align:'right', margin:0, isTextBox:true});
  // time axis: one tick per 10 minutes
  const ay = y+0.44;
  s.addShape(pres.ShapeType.line, {x:x, y:ay, w:CW, h:0, line:{color:RULE, width:0.75}});
  for (let i=0;i<=12;i++) {
    s.addShape(pres.ShapeType.line, {x:x+(CW/12)*i, y:ay, w:0, h:0.07, line:{color:tint, width:0.75}});
  }
  return ay+0.14;
}

// Rows are distributed to fill the track, so both sessions end on the same
// baseline even though their line counts differ.
function agenda(x, items, tint, yTop, yBottom) {
  const TGUT=0.52, tw=CW-TGUT, LH=0.165;
  const textH = items.reduce((a,it) => a + it[4]*LH, 0);
  const gap = Math.min(0.30, Math.max(0.085, (yBottom - yTop - textH) / (items.length - 1)));
  let y = yTop;
  items.forEach(it => {
    s.addText(it[0], {x:x, y:y+0.018, w:0.40, h:0.17, fontFace:MONO, fontSize:9, color:INK3,
                      align:'right', valign:'top', margin:0, isTextBox:true});
    s.addText([
      {text:it[1]+' ', options:{bold:true, color:it[3] ? tint : INK}},
      {text:it[2], options:{color:INK2}},
    ], {x:x+TGUT, y:y, w:tw, h:it[4]*LH, fontFace:SANS, fontSize:9.5,
        lineSpacingMultiple:1.12, valign:'top', margin:0, isTextBox:true});
    y += it[4]*LH + gap;
  });
}

let y1 = sessionHeader(C1, 'SESSION 1', 'Specify', ACC, TRACK_TOP);
s.addText('No code is written. The output is a specification the team can be held to.',
  {x:C1, y:y1, w:CW, h:0.2, fontFace:SANS, fontSize:9.5, italic:true, color:INK2, margin:0, isTextBox:true});
agenda(C1, [
  ["15′","Framing.","One prompt, one plausible converter — and nobody can review it",0,2],
  ["15′","The case.","Four documents, no index. Target, source, context, noise",0,1],
  ["20′","Constitution.","Rules a reviewer could prove were violated",0,1],
  ["30′","Specification.","Numbered requirements, each one falsifiable",0,1],
  ["25′","The clarification gate.","The agent lists what the spec does not determine",1,2],
  ["15′","Mapping table.","47 fields — and the five nobody in the room can answer",0,2],
], ACC, y1+0.28, 4.84);

let y2 = sessionHeader(C2, 'SESSION 2', 'Build and prove', BLUE, TRACK_TOP);
s.addText('The agent writes the code. The team proves it says what they meant.',
  {x:C2, y:y2, w:CW, h:0.2, fontFace:SANS, fontSize:9.5, italic:true, color:INK2, margin:0, isTextBox:true});
agenda(C2, [
  ["10′","The answers came back.","Amend the spec, close the assumptions",0,1],
  ["20′","Plan and tasks.","Now, finally, how — and the first task writes tests",0,1],
  ["40′","Implement.","The agent writes; the pair reviews against the spec",0,1],
  ["25′","Conformant is not correct.","A PASS and seven failures on one file",1,1],
  ["20′","The change request.","“The ET group wants the same for Magnifi”",1,1],
  ["5′","Debrief.","What each person does differently on Monday",0,1],
], BLUE, y2+0.28, 4.84);

/* the interval — the argument of the whole slide */
s.addText('1–2 wks', {x:GX, y:2.86, w:GW, h:0.3, fontFace:HEAD, fontSize:16, bold:true,
                      color:INK, align:'center', margin:0, isTextBox:true});
s.addText('The open questions go to the people who can actually answer them.',
  {x:GX+0.07, y:3.20, w:GW-0.14, h:0.7, fontFace:SANS, fontSize:9.5, color:INK2,
   align:'center', lineSpacingMultiple:1.15, margin:0, isTextBox:true});
s.addText('Teams finish the mapping table.',
  {x:GX+0.07, y:3.94, w:GW-0.14, h:0.4, fontFace:SANS, fontSize:8.5, italic:true, color:INK3,
   align:'center', lineSpacingMultiple:1.15, margin:0, isTextBox:true});

s.addShape(pres.ShapeType.line, {x:L, y:5.00, w:W, h:0, line:{color:RULE, width:0.75}});

/* ---------------- base ---------------- */
const BY=5.14, BA=L, BB=4.745, BC=8.99, BW=3.84;
function colHead(x, t) {
  s.addText(t, {x:x, y:BY, w:BW, h:0.18, fontFace:MONO, fontSize:8, bold:true, charSpacing:1.3,
                color:INK3, margin:0, isTextBox:true});
}

colHead(BA, 'WHY TWO SESSIONS, NOT ONE BLOCK');
let by = BY+0.26;
[["The clarification gap becomes real.","In one block a facilitator role-plays the customer. Across two, the questions reach the acquisition team and come back answered.",3],
 ["The split lands where the mode changes.","Intent, then execution. Two hours is the honest attention budget for each.",2],
 ["Session 1 stands alone.","If session 2 slips, the team still holds a spec, a mapping table and a question list.",2],
].forEach(b => {
  s.addText(b[0], {x:BA, y:by, w:BW, h:0.16, fontFace:SANS, fontSize:9.5, bold:true, color:INK, margin:0, isTextBox:true});
  s.addText(b[1], {x:BA, y:by+0.17, w:BW, h:b[2]*0.148, fontFace:SANS, fontSize:9, color:INK2,
                   lineSpacingMultiple:1.08, margin:0, isTextBox:true});
  by += 0.17 + b[2]*0.148 + 0.08;
});

colHead(BB, 'THE MOMENT IT TURNS ON — RUN LIVE');
s.addShape(pres.ShapeType.roundRect, {x:BB, y:BY+0.24, w:BW, h:0.92, rectRadius:0.02,
                                      fill:{color:PANEL}, line:{color:PANEL}});
s.addText([
  {text:'$ ', options:{color:PANEL_DIM}}, {text:'python -m onde_check converter.onde\n', options:{color:PANEL_INK}},
  {text:'PASS', options:{color:GO}}, {text:' · 41 groups · 0 errors\n\n', options:{color:PANEL_INK}},
  {text:'$ ', options:{color:PANEL_DIM}}, {text:'python -m pytest tests\n', options:{color:PANEL_INK}},
  {text:'7 failed', options:{color:NO}}, {text:', 11 passed', options:{color:PANEL_INK}},
], {x:BB+0.13, y:BY+0.31, w:BW-0.26, h:0.78, fontFace:MONO, fontSize:8, lineSpacingMultiple:1.05,
    margin:0, isTextBox:true});
s.addText([
  {text:'One file. Every mandatory field present, every type legal — and the probe is 1000× too big. ', options:{color:INK2}},
  {text:'The format’s own validator cannot see it, because HDF5 records no units.', options:{color:INK, bold:true}},
], {x:BB, y:BY+1.24, w:BW, h:0.6, fontFace:SANS, fontSize:9, lineSpacingMultiple:1.12, margin:0, isTextBox:true});

colHead(BC, 'WHAT THE TEAM LEAVES WITH');
let cy = BY+0.26;
[["A specification and a 47-row field mapping for the UltraVision → ONDE exporter",2],
 ["A working converter that passes ONDE conformance — and tests that prove what conformance cannot",2],
 ["The loop itself, reusable on migrations, API bridges and pricing rules",2],
].forEach(t => {
  s.addShape(pres.ShapeType.rect, {x:BC, y:cy+0.045, w:0.07, h:0.07, fill:{color:ACC}, line:{color:ACC}});
  s.addText(t[0], {x:BC+0.16, y:cy, w:BW-0.16, h:t[1]*0.15, fontFace:SANS, fontSize:9, color:INK2,
                   lineSpacingMultiple:1.12, margin:0, isTextBox:true});
  cy += t[1]*0.148 + 0.07;
});
s.addShape(pres.ShapeType.line, {x:BC, y:cy+0.04, w:BW, h:0, line:{color:RULE, width:0.75}});
s.addText('6–14 developers, working in pairs\n1 facilitator per 5 pairs\n1 domain expert, 20 min in session 1\nRunnable starter kit · 5-minute install',
  {x:BC, y:cy+0.12, w:BW, h:0.6, fontFace:MONO, fontSize:7.5, color:INK3, lineSpacingMultiple:1.12,
   margin:0, isTextBox:true});

s.addNotes('Leave-behind one-pager. Two 2-hour sessions with a 1-2 week interval; the interval is the argument, because it is the only version where the clarification questions reach the people who can actually answer them.');

pres.writeFile({fileName:'pitch-2x2h.pptx'}).then(f => console.log('wrote', f));
