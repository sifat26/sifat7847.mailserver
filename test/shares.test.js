const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');
const ts = require('typescript');

const id = 's'.repeat(22);
const owner = 'o'.repeat(32);
const editor = 'e'.repeat(32);
const hash = value => createHash('sha256').update(value).digest('hex');

function load(relativePath, aliases = {}) {
  const filename = path.resolve(__dirname, '../src', relativePath);
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const requireFromSource = createRequire(filename);
  new Function('require', 'module', 'exports', compiled)(name => aliases[name] || requireFromSource(name), module, module.exports);
  return module.exports;
}

function row(overrides = {}) {
  return { id, owner_hash: hash(owner), editor_hash: hash(editor), title: 'Shared notes', markdown: '# Cloud notes',
    allow_edits: true, revision: 3, updated_at: new Date().toISOString(), ...overrides };
}

function modules(t, execute) {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://test:dummy-password@localhost/mailmark?sslmode=require';
  t.after(() => { if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous; });
  const calls = [];
  const storage = load('lib/share-storage.ts', { '@neondatabase/serverless': { neon: () => async (strings, ...values) => {
    const query = strings.join('?').replace(/\s+/g, ' ').trim();
    calls.push({ query, values });
    return execute(query, values);
  } } });
  const handler = load('pages/api/shares/[[...share]].ts', { '@/lib/share-storage': storage }).default;
  return { storage, handler, calls };
}

function exchange(method, options = {}) {
  const headers = new Map();
  const request = { method, query: { share: options.id === null ? undefined : [options.id || id] },
    headers: { host: 'mailmark.example', origin: 'https://mailmark.example', 'x-mailmark-request': '1',
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}), ...options.headers },
    body: options.body, socket: { remoteAddress: '192.0.2.1' } };
  const response = { statusCode: 200, setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
  return { request, response, headers };
}

test('Neon shares separate viewer, editor and owner permissions and reject disabled or replaced edit keys', async t => {
  let saved = row();
  const { storage } = modules(t, () => [saved]);
  assert.equal((await storage.readShare(id)).permission, 'view');
  assert.equal((await storage.readShare(id, editor)).permission, 'edit');
  assert.equal((await storage.readShare(id, owner)).permission, 'owner');
  saved = row({ allow_edits: false });
  await assert.rejects(storage.readShare(id, editor), error => error.status === 403);
  assert.equal((await storage.readShare(id, owner)).permission, 'owner');
  saved = row({ editor_hash: hash('n'.repeat(32)) });
  await assert.rejects(storage.readShare(id, editor), error => error.status === 403);
  assert.equal((await storage.readShare(id, 'n'.repeat(32))).permission, 'edit');
  assert.equal(JSON.stringify(await storage.readShare(id, owner)).includes('hash'), false);
});

test('Neon creation stores hashed keys and returns only the creator the raw management keys', async t => {
  let inserted;
  const { storage } = modules(t, (query, values) => {
    assert.match(query, /^INSERT INTO mailmark_shares/);
    inserted = { id: values[0], owner_hash: values[1], editor_hash: values[2], title: values[3], markdown: values[4], allow_edits: values[5] };
    return [row({ ...inserted, revision: 1 })];
  });
  const created = await storage.createShare({ title: 'Private title', markdown: '# New notes' }, false);
  assert.match(created.document.id, /^[\w-]{22}$/);
  assert.notEqual(created.ownerToken, created.editToken);
  assert.equal(inserted.owner_hash, hash(created.ownerToken));
  assert.equal(inserted.editor_hash, hash(created.editToken));
  assert.equal(created.document.permission, 'owner');
  assert.equal(created.document.allowEdits, false);
  assert.equal(JSON.stringify(created.document).includes(created.ownerToken), false);
  assert.equal(JSON.stringify(created.document).includes(created.editToken), false);
});

test('saving checks revision and current permissions atomically and surfaces stale edits as conflicts', async t => {
  const saved = row();
  const { storage, calls } = modules(t, query => query.startsWith('UPDATE') ? [] : [saved]);
  await assert.rejects(storage.saveShare(id, editor, 1, { title: 'My edits', markdown: '# Unsaved' }), error => error.status === 409 && /edits are still here/.test(error.message));
  const update = calls.find(call => call.query.startsWith('UPDATE'));
  assert.match(update.query, /WHERE id = \? AND revision = \? AND \(owner_hash = \? OR \(editor_hash = \? AND allow_edits\)\)/);
  assert.deepEqual(update.values, ['My edits', '# Unsaved', id, 1, hash(editor), hash(editor)]);
  saved.allow_edits = false;
  await assert.rejects(storage.saveShare(id, editor, 3, { title: 'My edits', markdown: '# Unsaved' }), error => error.status === 403);
});

test('owner settings rotate edit keys without exposing hashes and reject stale or editor-only changes', async t => {
  let result = row();
  const { storage, calls } = modules(t, (query, values) => {
    if (query.startsWith('SELECT')) return [row()];
    if (!result) return [];
    return [{ ...result, allow_edits: values[0], editor_hash: values[1], revision: 4 }];
  });
  const rotated = await storage.configureShare(id, owner, 3, true, true);
  assert.match(rotated.editToken, /^[\w-]{32}$/);
  assert.match(calls[0].query, /WHERE id = \? AND owner_hash = \? AND revision = \?/);
  assert.equal(calls[0].values[1], hash(rotated.editToken));
  assert.equal(rotated.document.revision, 4);
  result = null;
  await assert.rejects(storage.configureShare(id, owner, 1, true, false), error => error.status === 409);
  await assert.rejects(storage.configureShare(id, editor, 3, false, false), error => error.status === 403);
});

test('sharing API rejects cross-origin mutations, view writes and editor ownership actions before writing', async t => {
  const { handler, calls } = modules(t, () => [row()]);
  for (const attempt of [
    exchange('POST', { id: null, headers: { origin: 'https://other.example' }, body: { title: 'Title', markdown: '# Test', allowEdits: false } }),
    exchange('PUT', { body: { title: 'Title', markdown: '# Test', revision: 3 } }),
    exchange('PATCH', { token: editor, body: { allowEdits: false, revision: 3 } }),
    exchange('DELETE', { token: editor }),
  ]) {
    await handler(attempt.request, attempt.response);
    assert.equal(attempt.response.statusCode, 403);
  }
  assert.equal(calls.some(call => !call.query.startsWith('SELECT')), false);
  const view = exchange('GET');
  await handler(view.request, view.response);
  assert.equal(view.response.body.document.permission, 'view');
  assert.equal(view.headers.get('cache-control'), 'private, no-store');
  assert.equal(view.headers.get('referrer-policy'), 'no-referrer');
  const invalid = exchange('GET', { id: 'broken' });
  await handler(invalid.request, invalid.response);
  assert.equal(invalid.response.statusCode, 404);
});

test('sharing API enforces content limits, write throttling and owner deletion; missing documents stay missing', async t => {
  let deleted = false;
  let throttled = false;
  const { handler, calls } = modules(t, query => {
    if (query.startsWith('SELECT')) return deleted ? [] : [row()];
    if (query.startsWith('INSERT INTO mailmark_share_limits')) return throttled ? [] : [{ key: 'hashed-client' }];
    if (query.startsWith('DELETE FROM mailmark_shares ')) { deleted = true; return [{ id }]; }
    return [];
  });
  for (const markdown of ['', 'x'.repeat(100001), '# Invalid\0']) {
    const invalid = exchange('POST', { id: null, body: { title: 'Title', markdown, allowEdits: true } });
    await handler(invalid.request, invalid.response);
    assert.equal(invalid.response.statusCode, 400);
  }
  throttled = true;
  const limited = exchange('DELETE', { token: owner });
  await handler(limited.request, limited.response);
  assert.equal(limited.response.statusCode, 429);
  assert.equal(limited.headers.get('retry-after'), '3600');
  assert.ok(calls.some(call => call.query === 'DELETE FROM mailmark_share_limits WHERE resets_at <= now()'));
  assert.equal(calls.find(call => call.query.startsWith('INSERT INTO mailmark_share_limits')).values[0].includes('192.0.2.1'), false);
  throttled = false;
  const revoke = exchange('DELETE', { token: owner });
  await handler(revoke.request, revoke.response);
  assert.equal(revoke.response.body.ok, true);
  assert.equal(calls.find(call => call.query.startsWith('DELETE FROM mailmark_shares ')).values[1], hash(owner));
  const missing = exchange('GET');
  await handler(missing.request, missing.response);
  assert.equal(missing.response.statusCode, 404);
  assert.equal(missing.response.body.document, undefined);
});

test('database configuration and service errors are explicit and never expose connection secrets', async t => {
  const { handler } = modules(t, () => { throw Object.assign(new Error('postgresql://private-password@host query contents'), { code: '42P01' }); });
  const log = t.mock.method(console, 'error', () => {});
  const failed = exchange('GET');
  await handler(failed.request, failed.response);
  assert.equal(failed.response.statusCode, 503);
  assert.equal(failed.response.body.code, 'schema_missing');
  assert.equal(JSON.stringify([failed.response.body, log.mock.calls.map(call => call.arguments)]).includes('private-password'), false);
  delete process.env.DATABASE_URL;
  const unconfigured = exchange('GET');
  await handler(unconfigured.request, unconfigured.response);
  assert.equal(unconfigured.response.statusCode, 503);
  assert.equal(unconfigured.response.body.code, 'not_configured');
});

test('maximum-size documents produce short links with separate fragment keys and no embedded content', async t => {
  const client = load('lib/shared-documents.ts');
  const doc = { title: 'Large document', markdown: '# ' + 'x'.repeat(99998), html: '' };
  let body;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/shares');
    body = JSON.parse(options.body);
    return Response.json({ document: { ...doc, id, revision: 1, updatedAt: new Date().toISOString(), allowEdits: true, permission: 'owner' }, ownerToken: owner, editToken: editor });
  });
  const result = await client.createSharedDocument(doc, true);
  assert.equal(body.markdown.length, 100000);
  const base = 'https://mailmark-studio.vercel.app/?view=reader#old=content';
  const view = client.sharedUrl(result.document.id, base);
  const edit = client.sharedUrl(result.document.id, base, 'edit', result.share.editToken);
  const management = client.sharedUrl(result.document.id, base, 'owner', result.share.ownerToken);
  assert.equal(new URL(view).hash, '');
  assert.equal(new URL(view).search, '');
  assert.ok([view, edit, management].every(url => url.length < 140 && !url.includes('xxxxx')));
  assert.deepEqual(client.sharedAccess(edit), { id, token: editor });
  assert.deepEqual(client.sharedAccess(management), { id, token: owner });
  assert.equal(client.sharedAccess('https://mailmark.example/s/%bad'), null);
});

test('client loads only the requested share, sends keys in authorization, and preserves useful errors and cancellation', async () => {
  const client = load('lib/shared-documents.ts');
  const document = { id, title: 'Notes', markdown: '# Remote only', html: '', revision: 1, updatedAt: new Date().toISOString(), allowEdits: true, permission: 'edit' };
  const loaded = await client.fetchSharedDocument(id, editor, undefined, async (url, options) => {
    assert.equal(url, `/api/shares/${id}`);
    assert.equal(options.headers.Authorization, `Bearer ${editor}`);
    assert.equal(options.cache, 'no-store');
    return Response.json({ document });
  });
  assert.equal(loaded.markdown, '# Remote only');
  await assert.rejects(client.fetchSharedDocument(id, undefined, undefined, async () => Response.json({ error: 'Deleted share' }, { status: 404 })), error => error.status === 404 && error.message === 'Deleted share');
  await assert.rejects(client.fetchSharedDocument(id, undefined, undefined, async () => Response.json({ document: { ...document, id: 'b'.repeat(22) } })), /invalid document/);
  await assert.rejects(client.fetchSharedDocument(id, undefined, undefined, async () => new Response('<html>Service error</html>', { status: 503 })), /unreadable response \(503\)/);
  const controller = new AbortController();
  const pending = client.fetchSharedDocument(id, editor, controller.signal, async (url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
  }));
  controller.abort(new DOMException('Cancelled', 'AbortError'));
  await assert.rejects(pending, error => error.name === 'AbortError');
});
