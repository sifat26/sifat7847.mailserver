const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
function load(relative, aliases = {}) {
  const filename = path.resolve(__dirname, '..', relative);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(name => aliases[name] || require(name), module, module.exports);
  return module.exports;
}
const vault = load('src/lib/vault.ts', { './shared-documents': load('src/lib/shared-documents.ts') });
test('vault validates note IDs, folder membership and bounded content', () => {
  const data = { folders: ['Work/Ideas'], notes: [{ id: 'note-1', title: 'Idea', folder: 'Work/Ideas', markdown: '' }] };
  assert(vault.validVault(data));
  assert(!vault.validVault({ ...data, notes: [...data.notes, ...data.notes] }));
  assert(!vault.validVault({ ...data, folders: ['../Work'] }));
  assert(!vault.validVault({ ...data, notes: [{ ...data.notes[0], folder: 'missing' }] }));
  assert(!vault.validVault({ ...data, notes: [{ ...data.notes[0], markdown: 'x'.repeat(100001) }] }));
  const share = { id: 'a'.repeat(22), ownerToken: 'b'.repeat(32), editToken: 'c'.repeat(32) };
  assert(vault.validVault({ ...data, notes: [{ ...data.notes[0], share }] }));
  assert(!vault.validVault({ ...data, notes: [{ ...data.notes[0], share: { ...share, ownerToken: '' } }] }));
});
test('wiki graph resolves paths and rejects ambiguous titles, ignoring code links', () => {
  const notes = [{ id: '1', title: 'Idea', folder: 'Work' }, { id: '2', title: 'Idea', folder: 'Home' }];
  assert.equal(vault.resolveNote(notes, 'Idea'), undefined);
  assert.equal(vault.resolveNote(notes, 'work/idea.md').id, '1');
  assert.deepEqual(vault.noteLinks('[[Work/Idea|label]] [[Other#Heading]] `[[hidden]]`\n```ts\n[[also hidden]]\n```'), ['Work/Idea', 'Other']);
  assert.deepEqual(vault.noteTags('Notes #work #বাংলা #work'), ['work', 'বাংলা']);
});
test('vault API requires identity, enforces origin and reports revision conflicts', async () => {
  let user; let origin = true; const calls = [];
  class AuthError extends Error { constructor() { super('Origin denied'); this.status = 403; } }
  const handler = load('src/pages/api/vault.ts', {
    '@/lib/vault': vault,
    '@/lib/google-auth': { AuthError, readSession: async () => ({ user }), requireSameOrigin: () => { if (!origin) throw new AuthError(); } },
    '@neondatabase/serverless': { neon: () => async (strings, ...params) => { calls.push(params); return []; } },
  }).default;
  const previous = process.env.DATABASE_URL; process.env.DATABASE_URL = 'test-only';
  async function request(method, body) { const response = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } }; await handler({ method, body }, response); return response; }
  try {
    assert.equal((await request('GET')).code, 401); assert.equal(calls.length, 0);
    user = { id: 'owner-a' };
    assert.equal((await request('GET')).body.revision, 0); assert.deepEqual(calls.pop(), ['owner-a']);
    origin = false; assert.equal((await request('PUT', { revision: 0, data: vault.emptyVault() })).code, 403); assert.equal(calls.length, 0);
    origin = true; assert.equal((await request('PUT', { revision: 0, data: vault.emptyVault() })).code, 409);
    assert.equal(calls[0][0], 'owner-a');
    assert.equal((await request('PUT', { revision: -1, data: vault.emptyVault() })).code, 400);
  } finally { if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous; }
});


test('vault folder moves reject descendants and preserve references through rename, move and restore', () => {
  const data = { folders: ['Work', 'Work/Ideas', 'Home'], notes: [
    { id: 'idea-1', title: 'Idea', folder: 'Work/Ideas', markdown: '# Idea' },
    { id: 'source-1', title: 'Source', folder: 'Home', markdown: '[[Work/Ideas/Idea#Part|Label]]\n' + String.fromCharCode(96) + '[[Work/Ideas/Idea]]' + String.fromCharCode(96) },
  ] };
  assert.throws(() => vault.moveVaultFolder(data, 'Work', 'Work/Ideas/Nested'), /descendants/);
  assert.throws(() => vault.moveVaultFolder(data, 'Work', 'Home'), /already exists/);
  assert.throws(() => vault.moveVaultFolder(data, 'Work', '../Bad'), /invalid/);
  const moved = vault.moveVaultFolder(data, 'Work', 'Projects');
  assert.equal(moved.notes[0].id, 'idea-1'); assert.equal(moved.notes[0].folder, 'Projects/Ideas');
  assert(moved.notes[1].markdown.startsWith('[[id:idea-1#Part|Label]]'));
  assert(moved.notes[1].markdown.includes('[[Work/Ideas/Idea]]'), 'code examples stay unchanged');
  assert.equal(vault.resolveNote(moved.notes, 'id:idea-1').id, 'idea-1');
  const renamed = vault.preserveVaultLinks(data, { ...data, notes: data.notes.map(note => note.id === 'idea-1' ? { ...note, title: 'Changed title' } : note) });
  assert(renamed.notes[1].markdown.startsWith('[[id:idea-1#Part|Label]]'));
  const trashed = moved.notes.map(note => note.id === 'idea-1' ? { ...note, deletedAt: Date.now() } : note);
  assert(vault.validVault({ ...moved, notes: trashed })); assert.equal(vault.resolveNote(trashed, 'id:idea-1'), undefined);
  assert.equal(vault.resolveNote(trashed.map(note => ({ ...note, deletedAt: undefined })), 'id:idea-1').id, 'idea-1');
  assert(!vault.validVault({ ...moved, notes: [{ ...moved.notes[0], deletedAt: 'yesterday' }] }));
});
