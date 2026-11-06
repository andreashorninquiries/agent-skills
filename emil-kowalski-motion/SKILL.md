---
name: emil-kowalski-motion
description: Web motion design in the style of Emil Kowalski (Sonner, Vaul, "Animations on the Web"). Use whenever adding, reviewing, or fixing animation and micro-interactions on web UI — transitions, hover/press states, accordions, dialogs, drawers, toasts, scroll reveals, page/element entrances. Triggers include "add motion", "animate this", "make it feel smooth/premium", "the animation feels off", "ease/easing", "spring", or any request to polish interaction feel. Enforces ease-out curves, transform/opacity-only animation, interruptibility, reduced-motion support, and restraint.
---

# Motion design — the Emil Kowalski school

Animation is not decoration. It explains state changes, directs attention, and makes an interface feel physical. If a motion doesn't clarify what just happened or where something came from, cut it. The goal is motion you *feel* but don't *notice*.

## When to use

Any time UI moves: transitions, hover/active/focus feedback, accordions, dialogs/drawers/sheets, toasts, dropdowns, tab indicators, scroll-triggered reveals, list reordering, entrance/exit. Also for diagnosing "the animation feels cheap/janky/off."

## The non-negotiables (apply every time)

1. **Animate `transform` and `opacity` only.** They run on the compositor at 60fps. Never animate `width`, `height`, `top`, `left`, `margin`, `padding` — they trigger layout/paint and stutter. For position use `translate`; for size use `scale` (or the Web Animations height pattern below when scale distorts content).
2. **Ease out, almost always.** Elements enter and settle with deceleration. Use `ease-out` curves. **Never use `ease` (the CSS default), `linear` (except continuous loops like spinners), `bounce`, or `elastic`** — they read dated and amateur.
3. **Keep it fast.** UI feedback: 150–250ms. Larger surfaces (dialogs, drawers): 250–400ms. Longer distance = slightly longer duration, but if you're past ~450ms for a UI transition, something's wrong. Exits are faster than entrances (the user already decided).
4. **Reduced motion is mandatory, not optional.** Every animation needs a `@media (prefers-reduced-motion: reduce)` path — typically an instant state change or a plain crossfade. Never ship motion that can't be turned off.
5. **Don't gate content visibility on a JS-triggered class.** The default (no-JS, headless, hidden-tab) state must be fully visible. Enhance from visible; never reveal from hidden. Transitions pause on hidden tabs — a hidden-by-default reveal ships blank.
6. **Interruptible.** A user re-triggering mid-animation should redirect smoothly, not queue or snap. Web Animations API and spring libraries handle this; chained `setTimeout` does not.
7. **Origin-aware.** Things should animate *from where they came*. A dropdown grows from its trigger (`transform-origin`), a toast slides from its edge, a modal scales from center. Motion without a spatial source feels arbitrary.
8. **Restraint.** One well-orchestrated entrance beats ten scattered micro-interactions. Not every element needs to move. The uniform reflex — one identical fade-up on every section — is the tell. Vary or omit.

## Easing reference (copy in)

```css
:root {
  /* enter / settle — the workhorses */
  --ease-out-quart: cubic-bezier(.25, 1, .5, 1);   /* most UI feedback */
  --ease-out-expo:  cubic-bezier(.16, 1, .3, 1);    /* reveals, larger moves */
  /* symmetric move (position A→B of a persistent element) */
  --ease-in-out-quart: cubic-bezier(.76, 0, .24, 1);
  /* durations */
  --dur-fast: .18s;   /* hovers, small toggles */
  --dur-mid:  .34s;   /* cards, accordions, chevrons */
  --dur-slow: .42s;   /* dialogs, drawers, page-level */
}
```

Springs (Framer Motion / `motion`) beat fixed cubic-beziers for anything draggable or physical (drawers, sheets, sliders). Sensible defaults: `{ type: "spring", stiffness: 400, damping: 30 }` for snappy UI; soften `stiffness` toward 200 for larger surfaces. Avoid visible overshoot on functional UI.

## Patterns

### Hover / press (transform + opacity only)
```css
.btn { transition: transform var(--dur-fast) var(--ease-out-quart), box-shadow var(--dur-fast) var(--ease-out-quart); }
.btn:hover  { transform: translateY(-2px); box-shadow: 0 10px 22px rgba(0,0,0,.15); }
.btn:active { transform: translateY(0); }   /* press resolves instantly */
```

### Scroll reveal — JS-gated, default-visible, staggered
```css
.js .reveal { opacity: 0; transform: translateY(20px);
  transition: opacity .7s var(--ease-out-expo), transform .7s var(--ease-out-expo); }
.js .reveal.in { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) { .js .reveal, .js .reveal.in { opacity:1; transform:none; transition:none; } }
```
```js
document.documentElement.classList.add('js'); // run early, in <head>, to prevent flash
// then, after DOM ready:
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!reduce && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -10% 0px', threshold: .12 });
  document.querySelectorAll('[data-reveal] > *, .reveal').forEach((el, i) => {
    el.classList.add('reveal'); el.style.transitionDelay = Math.min(i * 80, 320) + 'ms'; io.observe(el);
  });
}
```
Stagger within one list (≤80ms steps, capped) is legitimate; the same fade-up on every section is the reflex — don't.

### Accordion / disclosure — smooth height, progressive
Native `<details>` snaps. Animate height with the Web Animations API and keep the native element working without JS:
```js
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.querySelectorAll('details').forEach((d) => {
    const summary = d.querySelector('summary'), panel = d.querySelector('.panel');
    if (!summary || !panel) return;
    summary.addEventListener('click', (e) => {
      e.preventDefault();
      if (d.dataset.animating) return; d.dataset.animating = '1';
      const collapsing = d.open;
      if (collapsing) d.classList.add('closing'); else d.open = true;
      const full = panel.scrollHeight; panel.style.overflow = 'hidden';
      const frames = collapsing
        ? [{ height: full + 'px', opacity: 1 }, { height: '0px', opacity: 0 }]
        : [{ height: '0px', opacity: 0 }, { height: full + 'px', opacity: 1 }];
      panel.animate(frames, { duration: collapsing ? 240 : 340, easing: 'cubic-bezier(.16,1,.3,1)' })
        .onfinish = () => { panel.style.overflow = ''; panel.style.height = '';
          if (collapsing) { d.open = false; d.classList.remove('closing'); } delete d.dataset.animating; };
    });
  });
}
```

### Dialog / drawer / sheet
Scale + fade from origin for modals (`transform-origin: center; scale .96 → 1; opacity 0 → 1`, ~`--dur-slow`). Slide from the edge for drawers. Always animate the backdrop opacity in parallel. Exits run at ~0.8× the enter duration. For draggable sheets use a spring and make the drag interruptible (this is the Vaul model).

## Premium materials beyond transform/opacity
Used sparingly and bounded, these add depth: **blur** (`filter: blur()` for motion/focus depth), **backdrop-filter** (glass — purposeful, not default), **clip-path / mask** (directional reveals), **box-shadow/glow** (elevation on lift). Keep paint areas small; don't blur full-viewport layers every frame.

## Bans (rewrite if you catch yourself)
- `transition: all` — name the properties; `all` animates layout props by accident and tanks perf.
- `ease` / `linear` / `bounce` / `ease-in` on UI feedback — use the ease-out tokens.
- Animating `height`/`width`/`top`/`left`/`margin` directly — use transform or the WAAPI height pattern.
- Reveal-from-hidden with no visible fallback — blanks the page when JS/IO doesn't run.
- Entrance animation on every section, identical — the uniform-fade-up tell.
- Durations > ~450ms on routine UI transitions — feels sluggish.
- Motion with no `prefers-reduced-motion` alternative.

## Self-check before shipping
1. Does each animation explain a state change or direction? If not, cut it.
2. Transform/opacity only? (Inspect for layout-property transitions.)
3. Ease-out curve, fast duration, faster exit?
4. Does it survive `prefers-reduced-motion: reduce` and no-JS?
5. Can the user interrupt it mid-flight without a snap?
6. Is the page *quieter* than the sum of its animations, or is everything competing for attention?
