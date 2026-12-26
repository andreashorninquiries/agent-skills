// Just enough DOM to run the views in node:test: a tree, attributes, focus, forms and events. No layout or parsing.
export class Node {
  parentNode = null;
  remove() {
    const { activeElement, body } = globalThis.document;
    if (this.contains(activeElement)) globalThis.document.activeElement = body; // what browsers do
    if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this);
    this.parentNode = null;
  }
  contains(node) {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  before(node) {
    node.remove();
    node.parentNode = this.parentNode;
    this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 0, node);
  }
}

class Text extends Node {
  constructor(text) { super(); this.textContent = text; }
}

class Element extends Node {
  childNodes = [];
  attributes = {};
  listeners = {};
  dataset = {};
  style = {};
  constructor(tag) { super(); this.tag = tag; }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  append(...nodes) {
    for (const item of nodes) {
      const node = item instanceof Node ? item : new Text(String(item));
      node.remove();
      node.parentNode = this;
      this.childNodes.push(node);
    }
  }
  replaceChildren(...nodes) {
    for (const node of [...this.childNodes]) node.remove();
    this.append(...nodes);
  }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(text) { this.replaceChildren(text); }

  get hidden() { return 'hidden' in this.attributes; }
  set hidden(on) { if (on) this.attributes.hidden = ''; else delete this.attributes.hidden; }
  get value() {
    if (this.current !== undefined) return this.current;
    if (this.tag === 'select') return this.all('option')[0]?.value ?? '';
    return this.defaultValue ?? '';
  }
  set value(value) { this.current = String(value); }
  reset() { for (const el of this.all('input', 'select')) el.current = undefined; }

  focus() { if (globalThis.document.body.contains(this)) globalThis.document.activeElement = this; }
  scrollIntoView() {}
  all(...tags) {
    return this.childNodes.flatMap((n) => (n instanceof Element ? [...(tags.includes(n.tag) ? [n] : []), ...n.all(...tags)] : []));
  }
  querySelector(tag) { return this.all(tag)[0] ?? null; }

  addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
  // Resolves when the (possibly async) listeners are done.
  fire(type) {
    return Promise.all((this.listeners[type] ?? []).map((fn) => fn({ type, target: this, preventDefault() {} })));
  }

  // Test queries: by visible text or accessible name.
  button(name) { return this.all('button').find((b) => (b.attributes['aria-label'] ?? b.textContent) === name); }
  field(name) { return this.all('input', 'select').find((el) => el.attributes.name === name); }
  form(submitLabel) { return this.all('form').find((f) => f.button(submitLabel)); }
}

export function installDom() {
  const body = new Element('body');
  const storage = new Map();
  Object.assign(globalThis, {
    Node,
    document: { body, activeElement: body, createElement: (tag) => new Element(tag) },
    window: { confirm: () => true },
    location: { hash: '' },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    sessionStorage: {
      getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k),
    },
    FormData: class {
      constructor(form) { this.form = form; }
      [Symbol.iterator]() { return this.form.all('input').map((i) => [i.attributes.name, i.value]).values(); }
    },
  });
  return { newRoot() {
    const root = new Element('main');
    body.replaceChildren(root);
    globalThis.document.activeElement = body;
    return root;
  } };
}
