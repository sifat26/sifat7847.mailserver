const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');
function load(relative, aliases = {}) {
  const filename = path.resolve(__dirname, '../src', relative);
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  const requireFrom = createRequire(filename);
  new Function('require', 'module', 'exports', compiled)(name => aliases[name] || requireFrom(name), module, module.exports);
  return module.exports;
}
function fixture(t, initial = null) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map(initial === null ? [] : [['md_studio_library', typeof initial === 'string' ? initial : JSON.stringify(initial)]]);
  let blocked = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => storage.get(key) ?? null, setItem(key, value) { if (blocked) throw new Error('Storage quota reached'); storage.set(key, String(value)); } } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'localStorage', previous); else delete globalThis.localStorage; });
  t.mock.method(console, 'warn', () => {});
  const aliases = { '@/lib/documents': { DEFAULT_MARKDOWN: '# Welcome', titleFromMarkdown: text => text.split('\n')[0].replace(/^#\s*/, '') || 'Untitled document' }, '@/lib/shared-documents': load('lib/shared-documents.ts') };
  const create = () => load('store/use-studio-store.ts', aliases).useStudioStore;
  const store = create(); store.getState().hydrate();
  return { store, storage, create, block: value => { blocked = value; } };
}

test('existing library migration preserves IDs, text, versions and sharing keys', t => {
  const share = { id: 's'.repeat(22), ownerToken: 'o'.repeat(32), editToken: 'e'.repeat(32) };
  const draft = { id: 'stable-document', title: 'Existing title', markdown: '# Existing', updatedAt: 15, share, versions: [{ id: 'version-1', title: 'Before', markdown: 'Previous text', savedAt: 10, reason: 'manual' }] };
  const { store, storage, create } = fixture(t, { documents: [draft], activeId: draft.id });
  assert.equal(store.getState().activeId, draft.id);
  for (const key of ['id', 'title', 'markdown', 'versions', 'share']) assert.deepEqual(store.getState().documents[0][key], draft[key]);
  assert.equal(store.getState().retrySave(), true);
  assert.equal(JSON.parse(storage.get('md_studio_library')).version, 2);
  const reloaded = create(); reloaded.getState().hydrate();
  assert.deepEqual(reloaded.getState().documents, store.getState().documents);
});

test('nested folders preserve document references and reject cycles, missing parents and name collisions', t => {
  const { store, create } = fixture(t); const state = () => store.getState();
  const parent = state().createFolder('Projects'); const child = state().createFolder('Launch', parent);
  const id = state().createDocument('# Brief'); state().moveDocument(id, child);
  const link = load('lib/workspace-links.ts').internalDocumentLink(id, 'Brief');
  state().renameDocument(id, 'Renamed brief'); state().renameFolder(parent, 'Work');
  assert.equal(state().documents.find(doc => doc.id === id).folderId, child);
  assert(link.includes(id));
  assert.throws(() => state().moveFolder(parent, child), /descendants/);
  assert.throws(() => state().moveFolder(child, child), /descendants/);
  assert.throws(() => state().createFolder('Duplicate', 'missing'), /existing folder/);
  assert.throws(() => state().moveDocument(id, 'missing'), /existing folder/);
  assert.throws(() => state().createFolder('../bad'), /folder name/);
  assert.throws(() => state().createFolder('work'), /already exists/);
  state().moveFolder(child, null); state().toggleFavorite(id); state().selectDocument(id);
  const reloaded = create(); reloaded.getState().hydrate();
  assert.equal(reloaded.getState().documents.find(doc => doc.id === id).favorite, true);
  assert.equal(reloaded.getState().folders.find(folder => folder.id === child).parentId, null);
});

test('trash and restore retain document IDs, version history, folder trees and share ownership', t => {
  const { store, create } = fixture(t); const s = () => store.getState();
  const folder = s().createFolder('Work'); const child = s().createFolder('Ideas', folder);
  const id = s().createDocument('# Original'); s().moveDocument(id, child); s().updateMarkdown('# Edited');
  s().setDocumentShare(id, { id: 's'.repeat(22), ownerToken: 'o'.repeat(32), editToken: 'e'.repeat(32) });
  const before = s().documents.find(doc => doc.id === id);
  const separatelyDeleted = s().createDocument('# Earlier deleted'); s().moveDocument(separatelyDeleted, child); s().deleteDocument(separatelyDeleted);
  s().deleteFolder(folder);
  assert(s().documents.find(doc => doc.id === id).deletedAt);
  assert(!s().documents.find(doc => doc.id === s().activeId).deletedAt);
  const reloaded = create(); reloaded.getState().hydrate(); reloaded.getState().restoreFolder(folder);
  const restored = reloaded.getState().documents.find(doc => doc.id === id);
  for (const field of ['id', 'markdown', 'versions', 'share', 'folderId']) assert.deepEqual(restored[field], before[field]);
  assert.equal(restored.deletedAt, undefined);
  assert(reloaded.getState().documents.find(doc => doc.id === separatelyDeleted).deletedAt, 'previously deleted items must remain in Trash');
  reloaded.getState().deleteFolder(folder); reloaded.getState().restoreDocument(id);
  assert.equal(reloaded.getState().documents.find(doc => doc.id === id).folderId, undefined, 'single restore from trashed folder returns to root');
});

test('save failures retain in-memory edits, retry succeeds, and stale tabs cannot overwrite newer data', t => {
  const { store, storage, create, block } = fixture(t); const s = () => store.getState();
  block(true); s().updateMarkdown('# Work retained');
  assert.equal(s().saveStatus, 'error'); assert.equal(s().saved, false); assert.equal(s().documents[0].markdown, '# Work retained');
  block(false); assert.equal(s().retrySave(), true); assert.equal(s().saveStatus, 'saved');
  const other = create(); other.getState().hydrate(); other.getState().updateMarkdown('# Newer tab content');
  const saved = storage.get('md_studio_library');
  s().updateMarkdown('# Stale tab pending');
  assert.equal(s().saved, false); assert.match(s().storageError, /another tab/); assert.equal(storage.get('md_studio_library'), saved);
  assert.equal(s().documents.find(doc => doc.id === s().activeId).markdown, '# Stale tab pending');
});

test('malformed or unsupported library storage is never overwritten by hydration or edits', t => {
  const malformed = '{ invalid library'; const { store, storage } = fixture(t, malformed);
  assert.equal(store.getState().saveStatus, 'error');
  store.getState().updateMarkdown('# Recovery draft');
  assert.equal(storage.get('md_studio_library'), malformed);
  assert.equal(store.getState().retrySave(), false);
});

test('backup imports preserve originals and recover colliding IDs with remapped links', t => {
  const { store, create } = fixture(t); const s = () => store.getState();
  const folder = s().createFolder('Projects'); const id = s().createDocument('# Brief'); s().moveDocument(id, folder);
  const second = s().createDocument('[Brief](/?doc=' + id + ')'); s().moveDocument(second, folder);
  const backup = JSON.parse(JSON.stringify({ documents: s().documents, folders: s().folders }));
  s().updateMarkdown('New current content');
  const before = s().documents.length; s().importBackup(backup);
  assert.equal(s().documents.length, before + backup.documents.length);
  assert.equal(s().documents.find(doc => doc.id === second).markdown, 'New current content');
  const recovered = s().documents.find(doc => doc.id !== second && doc.title === backup.documents.find(doc => doc.id === second).title + ' (recovered)');
  const recoveredBrief = s().documents.find(doc => doc.id !== id && doc.title === 'Brief (recovered)');
  assert(recovered.markdown.includes(recoveredBrief.id)); assert.notEqual(recoveredBrief.folderId, folder);
  const reloaded = create(); reloaded.getState().hydrate(); assert(reloaded.getState().documents.some(doc => doc.id === recoveredBrief.id));
  const snapshot = JSON.stringify(s().documents);
  assert.throws(() => s().importBackup({ folders: [], documents: [{ id: 'bad', markdown: {} }] }), /invalid/);
  assert.equal(JSON.stringify(s().documents), snapshot);
});

test('backlink detection ignores code and internal links escape Markdown labels', () => {
  const links = load('lib/workspace-links.ts');
  assert.deepEqual(links.documentLinkIds('[Brief](/?doc=abc) [Again](/?doc=abc) ' + String.fromCharCode(96) + '[Code](/?doc=hidden)' + String.fromCharCode(96)), ['abc']);
  assert.equal(links.internalDocumentLink('stable-id', 'A [B]'), '[A \\[B\\]](/?doc=stable-id)');
});


test('opening a second tab does not write a normalized library over the first tab', t => {
  const { store, storage, create } = fixture(t);
  const before = storage.get('md_studio_library');
  const second = create(); second.getState().hydrate();
  assert.equal(storage.get('md_studio_library'), before);
  store.getState().updateMarkdown('# Still editable');
  assert.equal(store.getState().saved, true);
});

test('unknown storage versions are preserved without downgrade writes', t => {
  const original = { version: 99, documents: [{ id: 'future', title: 'Future', markdown: '# Keep me', updatedAt: 1 }], activeId: 'future' };
  const { store, storage } = fixture(t, original);
  assert.equal(store.getState().saved, false);
  assert.equal(storage.get('md_studio_library'), JSON.stringify(original));
});


test('failed email drafts survive composer navigation and can be retried without losing text', t => {
  const { block } = fixture(t);
  const drafts = load('lib/local-draft-storage.ts');
  block(true); assert.equal(drafts.saveLocalDraft('email_studio_draft', '<p>Pending email</p>'), false);
  assert.deepEqual(drafts.readLocalDraft('email_studio_draft', 'default'), { value: '<p>Pending email</p>', saved: false });
  assert(drafts.hasPendingLocalDrafts()); assert.equal(drafts.retryPendingLocalDrafts(), false);
  block(false); assert.equal(drafts.retryPendingLocalDrafts(), true);
  assert.deepEqual(drafts.readLocalDraft('email_studio_draft', ''), { value: '<p>Pending email</p>', saved: true });
});
