const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');

// Compile the actual client module so these checks also run on Node 20.
const sourcePath = path.resolve(__dirname, '../src/lib/documents.ts');
const compiled = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;
const loaded = { exports: {} };
new Function('require', 'module', 'exports', compiled)(createRequire(sourcePath), loaded, loaded.exports);
const { createSnapshot, loadDocument, toggleTask } = loaded.exports;

test('React document loader keeps snapshots independent from recipient drafts', async () => {
  const markdown = '# Sender document\n\nবাংলা **and** emoji 🌿';
  const link = createSnapshot(markdown, 'https://example.com/share/old?id=old#raw=old');
  const result = await loadDocument(link, '# Recipient draft', () => { throw new Error('Snapshots should not call the server.'); });
  assert.equal(result.markdown, markdown);
  assert.equal(result.title, 'Sender document');
  assert.equal(new URL(link).pathname, '/');
  assert.equal(new URL(link).searchParams.has('id'), false);
  assert.equal((await loadDocument('https://example.com/?view=reader', '')).markdown, '');
});

test('React shared loader rejects failed and malformed links without substituting the draft', async () => {
  const draft = '# Private recipient content';
  await assert.rejects(loadDocument('https://example.com/viewer/missing', draft, async () => new Response('{}', { status: 404 })), /could not be found/);
  await assert.rejects(loadDocument('https://example.com/?id=', draft), /incomplete/);
  await assert.rejects(loadDocument('https://example.com/#doc=v1.broken', draft));
  await assert.rejects(loadDocument('https://example.com/?id=invalid', draft, async () => Response.json({ document: { markdown: 42 } })), /empty or invalid/);
  const controller = new AbortController();
  const result = await loadDocument('https://example.com/share/valid', draft, async (url, options) => {
    assert.equal(url, '/api/share/valid');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.signal, controller.signal);
    return Response.json({ document: { markdown: '# Real legacy document' } });
  }, controller.signal);
  assert.equal(result.markdown, '# Real legacy document');
});

test('React checklist editing skips fenced examples and toggles only the selected task', () => {
  const markdown = '- [ ] First\n```md\n- [ ] Example\n```\n1. [X] Second\n~~~md\n- [ ] Another example\n~~~\n- [ ] Third';
  assert.equal(toggleTask(markdown, 1), markdown.replace('1. [X]', '1. [ ]'));
  assert.equal(toggleTask(markdown, 2), markdown.replace('- [ ] Third', '- [x] Third'));
  assert.equal(toggleTask(markdown, 20), markdown);
});
