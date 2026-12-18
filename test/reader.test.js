const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function createReader(fetch) {
  class Element {
    constructor() { this.children = []; this.attributes = {}; this.style = {}; this.textContent = ''; this.innerHTML = ''; }
    setAttribute(name, value) { this.attributes[name] = value; }
    replaceChildren() { this.innerHTML = ''; this.children = []; }
    append(...children) { this.children.push(...children); }
    querySelectorAll() { return []; }
  }
  const elements = new Map();
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement() { return new Element(); },
  };
  let draftReads = 0;
  const studio = { getMarkdown() { draftReads++; return '# WRONG LOCAL DRAFT'; }, parseToHtml(text) { return text; } };
  const context = vm.createContext({
    document, fetch, AbortSignal, MarkdownStudio: studio,
    window: { MarkdownStudio: studio }, console: { error() {} },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/viewer.js'), 'utf8'), context);
  return { reader: vm.runInContext('ReaderViewer', context), elements, draftReads: () => draftReads };
}

test('unavailable share never displays the local draft and disables document actions', async () => {
  const app = createReader(async () => ({ ok: false, status: 404 }));
  await app.reader.loadDocument({ shared: true, id: 'missing' });
  assert.equal(app.draftReads(), 0);
  assert.equal(app.reader.getCurrentDoc(), null);
  assert.equal(app.elements.get('reader-doc-title').textContent, 'Document unavailable');
  assert.equal(app.elements.get('btn-reader-pdf').disabled, true);
  assert.equal(app.elements.get('reader-markdown-content').children[0].children[0].textContent, 'Document unavailable');
});

test('an older fetch cannot replace a newer shared document', async () => {
  let finishFirst;
  const app = createReader((url) => url.endsWith('/first')
    ? new Promise((resolve) => { finishFirst = resolve; })
    : Promise.resolve({ ok: true, json: async () => ({ document: { title: 'Second', markdown: '# Second' } }) }));
  const first = app.reader.loadDocument({ shared: true, id: 'first' });
  await app.reader.loadDocument({ shared: true, id: 'second' });
  finishFirst({ ok: true, json: async () => ({ document: { title: 'First', markdown: '# First' } }) });
  await first;
  assert.equal(app.reader.getCurrentDoc().title, 'Second');
  assert.equal(app.elements.get('reader-markdown-content').innerHTML, '# Second');
  assert.equal(app.draftReads(), 0);
});
