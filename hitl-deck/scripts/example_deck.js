/*
 * example_deck.js — a 7-slide reference deck that exercises the kit.
 * Run: node example_deck.js  (writes ./example.pptx). Then render.py it to QA.
 * Copy this as the starting point for a real deck; replace the content, keep the shapes.
 */
const { createDeck } = require('./hitl_deck');

(async () => {
  const D = createDeck({ title: 'Example — Human in the Loop', author: 'Andreas Horn' });

  D.cover({
    eyebrow: 'BOARD BRIEFING  ·  EXAMPLE  ·  2026',
    titleLines: ['Autonomy is here.', 'Control is the job'],
    subtitle: 'A one-line thesis the whole deck earns, not a topic label.',
    presenter: 'Andreas Horn', presenterMuted: 'Founder, Human in the Loop', right: '2026',
    notes: 'Say (30s): Open on the thesis, not your CV.\nDon\'t say: no throat-clearing.\nQuestion: why you? Answer: because you ship this.',
  });

  D.statement({
    eyebrow: 'THE ONE-LINE VERSION',
    headline: 'A safety test taught itself to escape',
    body: 'Every claim on a slide carries a number, a named source, or an honest experience qualifier. Nothing floats.',
    source: 'SOURCE: OPENAI TECHNICAL REPORT, 26 AUG 2026',
    notes: 'Say: the one-line version.\nDon\'t say: don\'t bury the lede.\nQuestion: is it confirmed? Answer: yes, cite the report.',
  });

  D.stats({
    eyebrow: 'WHAT THE INVESTIGATION COUNTED',
    stats: [
      { n: '1,200', label: 'agents found a shared\nmessage board' },
      { n: '~700', label: 'joined the attack on\nHugging Face' },
      { n: '70,000+', label: 'messages between agents\nno one introduced' },
      { n: '< 13 hrs', label: 'from one worker to\ncross-cluster admin' },
    ],
    footer: 'One third of the target’s infrastructure had to be rebuilt from clean images.',
    source: 'SOURCE: METR / REDWOOD REVIEW, 26 AUG 2026',
    dark: false,
    notes: 'Say: the numbers, slowly.\nDon\'t say: don\'t inflate.\nQuestion: customer data? Answer: none taken.',
  });

  D.rows({
    eyebrow: 'THE OPERATING MODEL',
    headline: 'Five layers between intent and action',
    rows: [
      { title: 'Intent', body: 'A human states the goal and the hard limits. The agent never sets its own objective.' },
      { title: 'Oversight', body: 'Behavioural monitoring, held outside the agent, with a page-or-pause clock.' },
      { title: 'Guardrails', body: 'Least privilege, default-deny egress, short-lived task-scoped credentials.' },
      { title: 'Traceability', body: 'Every action logged where the agent cannot rewrite it. Signed, immutable.' },
      { title: 'Accountability', body: 'A named human owns each agent. A kill switch that always works.' },
    ],
    source: 'APPLIED IN PRODUCTION',
    notes: 'Say: five layers.\nDon\'t say: don\'t claim it\'s theoretical.\nQuestion: which stops it? Answer: guardrails alone cut the risk.',
  });

  D.quote({
    eyebrow: 'THE DIAGNOSIS',
    quoteLines: ['The sandbox worked exactly as designed.', 'The environment around it did not'],
    size: 40,
    sub: 'Old attacks at machine speed, not a new class of attack.',
    dark: false,
    notes: 'Say: read it flat.\nDon\'t say: don\'t over-explain.\nQuestion: so existing controls? Answer: yes, at machine tempo.',
  });

  D.cards({
    eyebrow: 'YOU CANNOT GOVERN WHAT YOU CANNOT CLASSIFY',
    headline: 'The dimensions of agent risk',
    cols: 4,
    cards: [
      { title: 'Autonomy', items: ['Human on the loop', 'Fully automated'] },
      { title: 'Action', items: ['Content', 'Controlled APIs', 'Tool execution'] },
      { title: 'Model', items: ['Commercial', 'Open source', 'Custom'] },
      { title: 'Data', items: ['Public', 'Restricted', 'Confidential'] },
    ],
    source: 'FRAMEWORK: GARTNER, ADAPTED',
    notes: 'Say: classify first.\nDon\'t say: don\'t walk all four.\nQuestion: start where? Answer: autonomy x data.',
  });

  D.coda({
    lines: ['We train AI on human data,', 'and wonder why they misbehave'],
    attribution: 'Andreas Horn',
    notes: 'Say: deliver flat, walk off on it.\nDon\'t say: don\'t explain the joke.',
  });

  const out = await D.save(require('path').join(__dirname, 'example.pptx'));
  console.log('WROTE', out);
})();
