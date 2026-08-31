const pptxgen = require('pptxgenjs');

const BG='0A0C11', CARD='11151C', BORDER='1E2531', SOFT='171D27';
const INK='E9EBEF', INK2='A4ABB9', INK3='7C8494', MUTED='8D95A5';
const ACC='5B8CFF', PANEL='05070B', GO='6FD69A', NO='FF8A66';
const SERIF='Cambria', SANS='Calibri', MONO='Courier New';

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';                 // 13.333 x 7.5
const s = pres.addSlide();
s.background = { color: BG };

const L=0.5, R=12.833;

/* ---------------- header ---------------- */
s.addText('HUMAN IN THE LOOP  ·  ADVISORY',
  {x:L, y:0.34, w:6, h:0.18, fontFace:MONO, fontSize:8.5, bold:true, charSpacing:1.5,
   color:ACC, margin:0, valign:'top', isTextBox:true});
s.addText('AI ENABLEMENT — ENGINEERING  ·  SESSIONS 02–03',
  {x:R-6, y:0.34, w:6, h:0.18, fontFace:MONO, fontSize:8.5, charSpacing:1.5,
   color:INK3, align:'right', margin:0, valign:'top', isTextBox:true});

s.addText([
  {text:'UltraVision to ONDE', options:{color:INK}},
  {text:'.', options:{color:ACC}},
], {x:L, y:0.56, w:10, h:0.56, fontFace:SERIF, fontSize:34, bold:true,
    margin:0, valign:'top', isTextBox:true});

s.addText([
  {text:'The case that carries Session 02 end to end, and opens the testing block in Session 03: ', options:{color:INK2}},
  {text:'export a phased-array ultrasonic acquisition to the COFREND/EPRI open format', options:{color:INK, bold:true}},
  {text:' — File → Save as → ONDE. Customers are asking for it, and the full exporter is weeks of work by hand.', options:{color:INK2}},
], {x:L, y:1.16, w:11.9, h:0.44, fontFace:SANS, fontSize:10.5, lineSpacingMultiple:1.15,
    margin:0, valign:'top', isTextBox:true});

/* ---------------- cards ---------------- */
const CY=1.76, CH=3.42;
const AX=L,   AW=6.95;
const BX=7.65, BW=5.18;

function card(x, w) {
  s.addShape(pres.ShapeType.roundRect, {x:x, y:CY, w:w, h:CH, rectRadius:0.02,
    fill:{color:CARD}, line:{color:BORDER, width:0.75}});
}
function cardHead(x, w, tag, note, name, nameH) {
  s.addText(tag, {x:x+0.24, y:CY+0.18, w:2.2, h:0.19, fontFace:MONO, fontSize:8.5, bold:true,
    charSpacing:1.4, color:ACC, margin:0, valign:'top', isTextBox:true});
  s.addText(note, {x:x+w-3.0-0.24, y:CY+0.18, w:3.0, h:0.19, fontFace:MONO, fontSize:8.5,
    color:INK3, align:'right', margin:0, valign:'top', isTextBox:true});
  s.addText(name, {x:x+0.24, y:CY+0.40, w:w-0.48, h:nameH, fontFace:SANS, fontSize:17, bold:true,
    color:INK, lineSpacingMultiple:1.05, margin:0, valign:'top', isTextBox:true});
}
function outcome(x, w, text, oy) {
  s.addShape(pres.ShapeType.line, {x:x+0.24, y:oy, w:w-0.48, h:0, line:{color:SOFT, width:0.75}});
  s.addText('OUTCOME', {x:x+0.24, y:oy+0.09, w:2.4, h:0.17, fontFace:MONO, fontSize:8,
    bold:true, charSpacing:1.3, color:ACC, margin:0, valign:'top', isTextBox:true});
  s.addText(text, {x:x+0.24, y:oy+0.29, w:w-0.48, h:0.4, fontFace:SANS, fontSize:10,
    color:INK, lineSpacingMultiple:1.1, margin:0, valign:'top', isTextBox:true});
}

card(AX, AW);
cardHead(AX, AW, 'SESSION 02', 'fills the session · 2h', 'Requirement to working slice', 0.3);
const items = [
  ["10′","Frame the case.","Four documents, no index. Scope one path through both systems",1],
  ["25′","Spec and the clarification gate.","The agent lists what the spec leaves open",1],
  ["20′","Mapping table, fanned out.","One subagent per ONDE class; pairs argue the uncertain rows",1],
  ["30′","Implement.","The agent writes. The pair reviews against the spec, not the code",1],
  ["20′","Version control as the task chain.","Ten tasks, ten commits, one PR, one CI run",1],
  ["15′","Close on green.","The conformance checker reports zero errors",1],
];
{
  const top=CY+0.80, bottom=CY+2.68, LH=0.165;
  const textH = items.reduce((a,i)=>a+i[3]*LH, 0);
  const gap = (bottom-top-textH)/(items.length-1);
  let y=top;
  items.forEach(it => {
    s.addText(it[0], {x:AX+0.24, y:y+0.017, w:0.36, h:0.17, fontFace:MONO, fontSize:8.5,
      color:INK3, align:'right', margin:0, valign:'top', isTextBox:true});
    s.addText([
      {text:it[1]+' ', options:{bold:true, color:INK}},
      {text:it[2], options:{color:INK2}},
    ], {x:AX+0.72, y:y, w:AW-0.96, h:it[3]*LH, fontFace:SANS, fontSize:9.5,
        lineSpacingMultiple:1.12, margin:0, valign:'top', isTextBox:true});
    y += it[3]*LH + gap;
  });
}
outcome(AX, AW, 'A tested vertical slice and a repeatable agent-first workflow.', CY+2.80);

card(BX, BW);
cardHead(BX, BW, 'SESSION 03', 'one block · ~25 min', 'Agent-driven testing,\nverified against intent', 0.56);
{
  const beats = [
    ["Re-run Session 02’s file.","The checker still says PASS.",1],
    ["Then the acceptance tests.","Seven failures — the probe is 1000× too big, every element index off by one.",2],
    ["The checker validates the schema.","Only tests written from the spec check the intent.",2],
  ];
  let y=CY+1.02;
  beats.forEach(bt => {
    s.addShape(pres.ShapeType.ellipse, {x:BX+0.26, y:y+0.055, w:0.06, h:0.06,
      fill:{color:ACC}, line:{color:ACC}});
    s.addText([
      {text:bt[0]+' ', options:{bold:true, color:INK}},
      {text:bt[1], options:{color:INK2}},
    ], {x:BX+0.44, y:y, w:BW-0.70, h:bt[2]*0.155, fontFace:SANS, fontSize:9.5,
        lineSpacingMultiple:1.1, margin:0, valign:'top', isTextBox:true});
    y += bt[2]*0.155 + 0.08;
  });

  const ty = CY+2.00;
  s.addShape(pres.ShapeType.roundRect, {x:BX+0.24, y:ty, w:BW-0.48, h:0.74, rectRadius:0.02,
    fill:{color:PANEL}, line:{color:SOFT, width:0.75}});
  s.addText([
    {text:'$ ', options:{color:INK3}}, {text:'python -m onde_check converter.onde\n', options:{color:INK2}},
    {text:'PASS', options:{color:GO}}, {text:' · 41 groups · 0 errors\n\n', options:{color:INK2}},
    {text:'$ ', options:{color:INK3}}, {text:'python -m pytest tests\n', options:{color:INK2}},
    {text:'7 failed', options:{color:NO}}, {text:', 11 passed', options:{color:INK2}},
  ], {x:BX+0.38, y:ty+0.08, w:BW-0.76, h:0.62, fontFace:MONO, fontSize:8,
      lineSpacingMultiple:1.02, margin:0, valign:'top', isTextBox:true});
}
outcome(BX, BW, 'A test suite the team can defend, and a rule for when generated tests are not enough.', CY+2.80);

/* ---------------- base ---------------- */
const BY=5.40, W3=3.88, X1=L, X2=4.73, X3=8.96;
function colHead(x, t) {
  s.addText(t, {x:x, y:BY, w:W3, h:0.17, fontFace:MONO, fontSize:8, bold:true, charSpacing:1.3,
    color:INK3, margin:0, valign:'top', isTextBox:true});
}
function blocks(x, rows, bodyColor, leadColor) {
  let y = BY+0.26;
  rows.forEach(r => {
    s.addText([
      {text:r[0] ? r[0]+' ' : '', options:{bold:true, color:leadColor}},
      {text:r[1], options:{color:bodyColor}},
    ], {x:x, y:y, w:W3, h:r[2]*0.145, fontFace:SANS, fontSize:9.5,
        lineSpacingMultiple:1.08, margin:0, valign:'top', isTextBox:true});
    y += r[2]*0.145 + 0.085;
  });
  return y;
}

colHead(X1, 'HOW THE CASE COVERS SESSION 02');
blocks(X1, [
  ["Business case → vertical slice.","One Save-as-ONDE path, finished and tested inside the session",2],
  ["Context engineering.","Standing context (constitution), task context (spec), domain knowledge (mapping table)",2],
  ["Version control.","The task chain becomes branches, commits and a reviewed PR",2],
  ["Subagents.","47 mapping rows fanned across ten ONDE classes, then consolidated by hand",2],
], INK2, INK);

colHead(X2, 'OUTSIDE THIS CASE — NEEDS ITS OWN MATERIAL');
blocks(X2, [
  ["","Modernization pilot for the legacy install base",1],
  ["","Agents in the GitHub workflow: repo rules, PR review, CI",1],
  ["","Access, credential and approval guardrails",1],
  ["The case supplies Session 03’s testing block only.","The other three bullets are separate builds",2],
], MUTED, INK2);

colHead(X3, 'WHY THIS CASE AND NOT A TOY');
const endY = blocks(X3, [
  ["Real.","ONDE is a published COFREND/EPRI format. The request came from Eddyfi’s customers, not from us",2],
  ["Finishable.","The full exporter is weeks of work. One scan on one plate is one session",2],
  ["Unverifiable by eye.","A wrong file opens cleanly and passes the format’s own validator. That is the lesson",2],
], INK2, INK);
s.addShape(pres.ShapeType.line, {x:X3, y:endY+0.03, w:W3, h:0, line:{color:SOFT, width:0.75}});
s.addText('6–14 developers in pairs  ·  starter kit installs in 5 min',
  {x:X3, y:endY+0.11, w:W3, h:0.2, fontFace:MONO, fontSize:7.5, color:INK3,
   margin:0, valign:'top', isTextBox:true});

s.addNotes('Companion to the AI Enablement - Engineering proposal. Shows the concrete Eddyfi case that fills Session 02 and supplies Session 03 testing block. Session 03 bullets on modernization, GitHub workflow and guardrails need separate material.');

pres.writeFile({fileName:'case-sessions-02-03.pptx'}).then(f => console.log('wrote', f));
