const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const ts = require('typescript');

function clientModule(relativePath, aliases = {}) {
  const filename = path.resolve(__dirname, '../src', relativePath);
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  const requireFromSource = createRequire(filename);
  new Function('require', 'module', 'exports', compiled)((name) => aliases[name] || requireFromSource(name), loaded, loaded.exports);
  return loaded.exports;
}

function googleAuthModules(t) {
  const settings = { AUTH_URL: 'https://mailmark-studio.vercel.app', AUTH_SECRET: 'test-session-secret-with-more-than-32-characters',
    NEXT_PUBLIC_GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'server-only-test-secret' };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const auth = clientModule('lib/google-auth.ts', { './google-drive': clientModule('lib/google-drive.ts') });
  const handler = clientModule('pages/api/auth/[...route].ts', { '@/lib/google-auth': auth }).default;
  return { auth, handler };
}

function authExchange(route, method = 'GET', cookie = '', extra = {}) {
  const headers = new Map();
  const request = { method, headers: { host: 'mailmark-studio.vercel.app', cookie, ...extra.headers }, query: { route: route.split('/'), ...extra.query }, body: extra.body };
  const response = {
    statusCode: 200,
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    getHeader(name) { return headers.get(name.toLowerCase()); },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    redirect(code, value) { this.statusCode = code; this.location = value; return this; },
  };
  return { request, response, headers };
}

function responseCookie(response, name = '__Host-mailmark_session') {
  const cookies = response.getHeader('set-cookie');
  return (Array.isArray(cookies) ? cookies : [cookies]).findLast(value => value?.startsWith(`${name}=`))?.split(';')[0] || '';
}

test('Google redirect flow uses PKCE, verified nonce and state; Drive scope is incremental', async (t) => {
  const { auth } = googleAuthModules(t);
  const { createHash } = require('node:crypto');
  const { flow, url } = await auth.beginAuthorization('signin');
  const params = new URL(url).searchParams;
  assert.equal(params.get('redirect_uri'), 'https://mailmark-studio.vercel.app/api/auth/callback/google');
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.equal(params.get('code_challenge'), createHash('sha256').update(flow.verifier).digest('base64url'));
  assert.equal(params.get('scope'), 'openid email profile');
  assert.equal(params.get('client_secret'), null);
  auth.validateFlow(flow, flow.state);
  assert.throws(() => auth.validateFlow(flow, 'bad-state'), /could not be verified/);
  assert.throws(() => auth.validateFlow({ ...flow, startedAt: Date.now() - 601_000 }, flow.state), /expired/);
  const payload = { sub: 'user1', email: 'person@example.com', email_verified: true, name: 'Person', nonce: flow.nonce };
  assert.equal(auth.verifiedUser(payload, flow.nonce).id, 'user1');
  assert.throws(() => auth.verifiedUser({ ...payload, nonce: 'wrong' }, flow.nonce), /verified account/);
  assert.throws(() => auth.verifiedUser({ ...payload, email_verified: false }, flow.nonce), /verified account/);
  const drive = await auth.beginAuthorization('drive', auth.verifiedUser(payload, flow.nonce));
  assert.ok(new URL(drive.url).searchParams.get('scope').includes('https://www.googleapis.com/auth/drive.file'));
  assert.equal(drive.flow.accountId, 'user1');
});

test('Google session cookies encrypt tokens, reject tampering and expire; session API hides tokens', async (t) => {
  const { auth, handler } = googleAuthModules(t);
  const exchange = authExchange('session');
  const session = await auth.readSession(exchange.request, exchange.response);
  Object.assign(session, { user: { id: 'user1', email: 'person@example.com', name: 'Person' }, expiresAt: Date.now() + 60_000,
    drive: { accessToken: 'private-access-token', refreshToken: 'private-refresh-token', expiresAt: Date.now() + 120_000 } });
  await session.save();
  const cookie = responseCookie(exchange.response);
  assert.ok(cookie);
  assert.equal(cookie.includes('private-access-token'), false);
  const rawCookie = exchange.response.getHeader('set-cookie').join(';');
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(rawCookie.includes(attribute));
  const api = authExchange('session', 'GET', cookie);
  await handler(api.request, api.response);
  assert.equal(api.response.body.user.id, 'user1');
  assert.equal(api.response.body.driveConnected, true);
  assert.equal(JSON.stringify(api.response.body).includes('private-'), false);
  assert.equal(api.headers.get('cache-control'), 'private, no-store');
  const separator = cookie.indexOf('=');
  const sealed = decodeURIComponent(cookie.slice(separator + 1)).split('*');
  sealed[4] = (sealed[4][0] === 'A' ? 'B' : 'A') + sealed[4].slice(1);
  const tampered = authExchange('session', 'GET', cookie.slice(0, separator + 1) + encodeURIComponent(sealed.join('*')));
  await handler(tampered.request, tampered.response);
  assert.equal(tampered.response.body.user, null);
  session.expiresAt = Date.now() - 1;
  await session.save();
  const expired = authExchange('session', 'GET', responseCookie(exchange.response));
  await handler(expired.request, expired.response);
  assert.equal(expired.response.body.user, null);
  const large = authExchange('session');
  const sized = await auth.readSession(large.request, large.response);
  Object.assign(sized, { user: { id: '1'.repeat(32), email: 'e'.repeat(242) + '@example.com', name: 'n'.repeat(128) }, expiresAt: Date.now() + 60_000,
    drive: { accessToken: 'a'.repeat(1024), refreshToken: 'r'.repeat(512), expiresAt: Date.now() + 120_000 } });
  await sized.save();
  assert.ok(large.response.getHeader('set-cookie')[0].length <= 4096);
});

test('Google token and logout routes reject cross-origin requests and signed-out access', async (t) => {
  const { auth, handler } = googleAuthModules(t);
  const protectedHeaders = { origin: 'https://mailmark-studio.vercel.app', 'x-mailmark-request': '1' };
  const denied = authExchange('google', 'POST', '', { headers: { ...protectedHeaders, origin: 'https://other.example' }, body: {} });
  await handler(denied.request, denied.response);
  assert.equal(denied.response.statusCode, 403);
  const signedOut = authExchange('drive-token', 'POST', '', { headers: protectedHeaders, body: {} });
  await handler(signedOut.request, signedOut.response);
  assert.equal(signedOut.response.statusCode, 401);
  const saved = authExchange('session');
  const session = await auth.readSession(saved.request, saved.response);
  session.user = { id: 'user1', email: 'person@example.com', name: 'Person' }; session.expiresAt = Date.now() + 60_000;
  await session.save();
  const logout = authExchange('logout', 'POST', responseCookie(saved.response), { headers: protectedHeaders, body: {} });
  await handler(logout.request, logout.response);
  assert.equal(logout.response.body.ok, true);
  assert.match(logout.response.getHeader('set-cookie').join(';'), /Max-Age=0/);
  const unsafeLogout = authExchange('logout', 'GET');
  await handler(unsafeLogout.request, unsafeLogout.response);
  assert.equal(unsafeLogout.response.statusCode, 405);
});

test('Google callback requires state and verifies identity before saving a persistent session', async (t) => {
  const { auth, handler } = googleAuthModules(t);
  const { OAuth2Client } = require('google-auth-library');
  const user = { sub: 'user1', email: 'person@example.com', email_verified: true, name: 'Person' };
  const start = await auth.beginAuthorization('signin');
  t.mock.method(OAuth2Client.prototype, 'getToken', async (options) => {
    assert.equal(options.codeVerifier, start.flow.verifier);
    return { tokens: { id_token: 'signed-id-token', access_token: 'test-access', scope: 'openid email profile' } };
  });
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async (options) => {
    assert.equal(options.idToken, 'signed-id-token');
    assert.equal(options.audience, 'test-client.apps.googleusercontent.com');
    return { getPayload: () => ({ ...user, nonce: start.flow.nonce }) };
  });
  const pending = authExchange('google');
  const flow = await auth.readFlow(pending.request, pending.response);
  Object.assign(flow, start.flow); await flow.save();
  const cookie = responseCookie(pending.response, '__Host-mailmark_oauth');
  const bad = authExchange('callback/google', 'GET', cookie, { query: { code: 'test-code', state: 'wrong' } });
  await handler(bad.request, bad.response);
  assert.match(bad.response.location, /authError=invalid_state/);
  assert.equal(OAuth2Client.prototype.getToken.mock.callCount(), 0);
  const callback = authExchange('callback/google', 'GET', cookie, { query: { code: 'test-code', state: start.flow.state } });
  await handler(callback.request, callback.response);
  assert.equal(callback.response.location, '/?auth=success');
  assert.ok(responseCookie(callback.response));
  const denied = authExchange('callback/google', 'GET', cookie, { query: { error: 'access_denied', state: start.flow.state } });
  await handler(denied.request, denied.response);
  assert.match(denied.response.location, /authError=access_denied/);
  const log = t.mock.method(console, 'error', () => {});
  OAuth2Client.prototype.verifyIdToken.mock.mockImplementation(async () => { throw new Error('Invalid signature'); });
  const unverified = authExchange('callback/google', 'GET', cookie, { query: { code: 'bad-token', state: start.flow.state } });
  await handler(unverified.request, unverified.response);
  assert.match(unverified.response.location, /authError=google_error/);
  assert.equal(responseCookie(unverified.response), '');
  assert.equal(log.mock.callCount(), 1);
});

test('Google refresh replaces expired access, keeps identity on revocation and surfaces temporary failures', async (t) => {
  const { auth } = googleAuthModules(t);
  const session = { user: { id: 'user1' }, drive: { accessToken: 'expired', refreshToken: 'refresh-secret', expiresAt: Date.now() - 1 } };
  const refreshed = await auth.currentDriveToken(session, async token => {
    assert.equal(token, 'refresh-secret');
    return { access_token: 'new-access', expiry_date: Date.now() + 3600_000 };
  });
  assert.equal(refreshed.accessToken, 'new-access');
  assert.equal(refreshed.refreshToken, 'refresh-secret');
  session.drive.expiresAt = Date.now() - 1;
  await assert.rejects(auth.currentDriveToken(session, async () => { throw new Error('Network down'); }), /Try again shortly/);
  assert.ok(session.drive);
  await assert.rejects(auth.currentDriveToken(session, async () => { throw { response: { data: { error: 'invalid_grant' } } }; }), /revoked or expired/);
  assert.equal(session.drive, undefined);
  assert.equal(session.user.id, 'user1');
});

test('encrypted snapshots round trip Unicode, randomize links, and reject wrong passwords and tampering', async () => {
  const { encryptSnapshot, decryptSnapshot, isEncryptedSnapshot } = clientModule('lib/encrypted-snapshots.ts');
  const markdown = '# Private notes\n\nবাংলা ✨ $x^2$';
  const password = 'a long private passphrase';
  const first = await encryptSnapshot(markdown, password, 'https://example.com/');
  const second = await encryptSnapshot(markdown, password, 'https://example.com/');
  assert.notEqual(first, second);
  assert.equal(isEncryptedSnapshot(first), true);
  assert.equal(first.includes(password), false);
  assert.equal(first.includes('Private'), false);
  assert.equal(await decryptSnapshot(first, password), markdown);
  await assert.rejects(decryptSnapshot(first, 'incorrect password'), /incorrect or the link/);
  const split = first.lastIndexOf('.') + 1;
  const tampered = first.slice(0, split) + (first[split] === 'A' ? 'B' : 'A') + first.slice(split + 1);
  await assert.rejects(decryptSnapshot(tampered, password), /incorrect or the link/);
  await assert.rejects(decryptSnapshot('https://example.com/#doc=v2.bad', password), /incomplete/);
  await assert.rejects(encryptSnapshot(markdown, 'short', first), /12 and 256/);
});

test('Drive upload sends private metadata, confirms chunks, and surfaces denied uploads', async (t) => {
  const { uploadDriveFile, listDriveFiles } = clientModule('lib/google-drive.ts');
  const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    if (options.method === 'POST') return new Response(null, { headers: { Location: 'https://www.googleapis.com/upload/drive/v3/files?session=test' } });
    return Response.json({ id: 'file1', name: 'notes.txt', mimeType: 'text/plain', size: '5' });
  });
  const progress = [];
  const result = await uploadDriveFile(file, 'test-token', new AbortController().signal, value => progress.push(value));
  assert.equal(result.id, 'file1');
  const metadata = JSON.parse(requests[0].options.body);
  assert.deepEqual(metadata.appProperties, { mailmark: 'true' });
  assert.equal(metadata.permissions, undefined);
  assert.equal(requests[1].options.headers['Content-Range'], 'bytes 0-4/5');
  assert.deepEqual(progress, [100]);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, { status: 403 }));
  await assert.rejects(uploadDriveFile(file, 'test-token', new AbortController().signal, () => {}), /denied access/);
  await assert.rejects(listDriveFiles('test-token', new AbortController().signal), /denied access/);
});

test('Drive sharing grants only named viewer access and Google documents export privately as PDF', async (t) => {
  const { shareDriveFile, downloadDriveFile } = clientModule('lib/google-drive.ts');
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return new Response('PDF', { headers: { 'Content-Type': 'application/pdf' } });
  });
  const signal = new AbortController().signal;
  await shareDriveFile('file/id', 'viewer@example.com', 'test-token', signal);
  assert.deepEqual(JSON.parse(calls[0].options.body), { type: 'user', role: 'reader', emailAddress: 'viewer@example.com' });
  assert.ok(calls[0].url.includes('sendNotificationEmail=true'));
  await assert.rejects(shareDriveFile('file/id', 'invalid', 'test-token', signal), /valid recipient/);
  assert.equal(calls.length, 1);
  const blob = await downloadDriveFile({ id: 'doc', name: 'Report', mimeType: 'application/vnd.google-apps.document' }, 'test-token', signal);
  assert.equal(blob.type, 'application/pdf');
  assert.ok(calls[1].url.includes('/export?mimeType=application%2Fpdf'));
  assert.equal(calls[1].options.headers.Authorization, 'Bearer test-token');
});

test('Prettier formats TypeScript, SCSS and email HTML and rejects invalid code', async () => {
  const { formatCode } = clientModule('lib/format-code.ts');
  assert.match(await formatCode('const x:number=1', 'file.ts'), /const x: number = 1;/);
  assert.match(await formatCode('$color:red;.a{color:$color}', 'file.scss'), /\$color: red;/);
  assert.match(await formatCode('<table><tr><td>Hello</td></tr></table>', 'email.html'), /Hello/);
  await assert.rejects(formatCode('const =', 'file.ts'));
  await assert.rejects(formatCode('binary', 'file.exe'), /not supported/);
});

test('outline includes nested and HTML headings with the preview IDs, including H4 slug collisions', async () => {
  const filename = path.resolve(__dirname, '../src/lib/markdown.ts');
  const requireFromSource = createRequire(filename);
  // Resolve ESM imports explicitly so the test also works on the Node 20 minimum.
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2020 },
  }).outputText.replace(/from (['"])([^'"]+)\1/g, (_, quote, name) => `from ${quote}${pathToFileURL(requireFromSource.resolve(name)).href}${quote}`);
  const { extractOutline, markdownTree } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
  const source = '#### Repeat\n\n# Repeat\n\n> ## Nested *heading*\n\n<h3 id="custom">HTML <em>heading</em></h3>\n\n# Energy $E=mc^2$';
  const outline = extractOutline(source);
  assert.deepEqual(outline.slice(0, 3), [
    { id: 'repeat-1', text: 'Repeat', level: 1 },
    { id: 'nested-heading', text: 'Nested heading', level: 2 },
    { id: 'user-content-custom', text: 'HTML heading', level: 3 },
  ]);
  assert.equal(outline[3].text, 'Energy E=mc^2');
  const renderedIds = [];
  function headings(node) {
    if (/^h[1-3]$/.test(node.tagName || '')) renderedIds.push(node.properties.id);
    for (const child of node.children || []) headings(child);
  }
  headings(markdownTree(source));
  assert.deepEqual(outline.map((heading) => heading.id), renderedIds);
});

test('library copies preserve drafts, mirror the selected document, and recover the saved status', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map();
  let blocked = false;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => {
        if (blocked) throw new Error('Storage quota reached');
        storage.set(key, String(value));
      },
    },
  });

  await t.test('version history preserves edits across reloads and makes restores reversible within bounded history', (t) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const storage = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)),
    } });
    t.after(() => { if (previous) Object.defineProperty(globalThis, 'localStorage', previous); else delete globalThis.localStorage; });
    const documents = clientModule('lib/documents.ts');
    const load = () => clientModule('store/use-studio-store.ts', { '@/lib/documents': documents, '@/lib/shared-documents': clientModule('lib/shared-documents.ts') }).useStudioStore;
    const store = load(); store.getState().hydrate();
    const id = store.getState().createDocument('# Original');
    store.getState().updateMarkdown('# Changed');
    const original = store.getState().documents.find(doc => doc.id === id).versions[0];
    assert.equal(original.markdown, '# Original');
    store.getState().saveVersion(id);
    const count = store.getState().documents.find(doc => doc.id === id).versions.length;
    store.getState().saveVersion(id);
    assert.equal(store.getState().documents.find(doc => doc.id === id).versions.length, count);
    store.getState().updateMarkdown('# Latest unsaved checkpoint');
    store.getState().restoreVersion(id, original.id);
    const restored = store.getState().documents.find(doc => doc.id === id);
    assert.equal(restored.markdown, '# Original');
    assert.equal(restored.versions[0].markdown, '# Latest unsaved checkpoint');
    assert.equal(restored.versions[0].reason, 'before-restore');
    assert.equal(storage.get('md_studio_draft'), '# Original');
    const reloaded = load(); reloaded.getState().hydrate();
    assert.deepEqual(reloaded.getState().documents.find(doc => doc.id === id).versions, restored.versions);
    for (let index = 0; index < 25; index++) {
      store.getState().updateMarkdown(`${index} ${'x'.repeat(90000)}`); store.getState().saveVersion(id);
    }
    const versions = store.getState().documents.find(doc => doc.id === id).versions;
    assert.ok(versions.length <= 20);
    assert.ok(versions.reduce((total, version) => total + version.markdown.length, 0) <= 500000);
    assert.equal(versions[0].markdown.startsWith('24 '), true);
    const copyId = store.getState().duplicateDocument(id);
    assert.deepEqual(store.getState().documents.find(doc => doc.id === copyId).versions, []);
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  const warnings = t.mock.method(console, 'warn', () => {});
  const documents = clientModule('lib/documents.ts');
  const aliases = { '@/lib/documents': documents, '@/lib/shared-documents': clientModule('lib/shared-documents.ts') };
  const { useStudioStore } = clientModule('store/use-studio-store.ts', aliases);
  const store = () => useStudioStore.getState();
  store().hydrate();
  const original = store().documents[0];
  const copyId = store().createDocument('# Shared document\n\nAn editable copy.');
  store().renameDocument(copyId, 'Reader copy');
  assert.equal(store().documents.find((doc) => doc.id === original.id).markdown, original.markdown);
  const duplicateId = store().duplicateDocument(copyId);
  assert.equal(storage.get('md_studio_draft'), '# Shared document\n\nAn editable copy.');
  assert.equal(JSON.parse(storage.get('md_studio_library')).activeId, duplicateId);
  store().deleteDocument(duplicateId);
  store().selectDocument(original.id);
  assert.equal(storage.get('md_studio_draft'), original.markdown);

  blocked = true;
  store().renameDocument(original.id, 'Unsaved title');
  assert.equal(store().saved, false);
  assert.ok(warnings.mock.callCount() > 0);
  blocked = false;
  store().renameDocument(original.id, 'Restored title');
  assert.equal(store().saved, true);

  const restored = clientModule('store/use-studio-store.ts', aliases).useStudioStore;
  restored.getState().hydrate();
  assert.equal(restored.getState().activeId, original.id);
  assert.equal(restored.getState().documents.find((doc) => doc.id === original.id).title, 'Restored title');
  assert.equal(restored.getState().documents.find((doc) => doc.id === copyId).title, 'Reader copy');

  await t.test('file imports keep filenames and existing drafts, including repeated and empty files after reload', () => {
    const before = store().documents.map(doc => ({ id: doc.id, title: doc.title, markdown: doc.markdown }));
    const importedId = store().createDocument('# Different heading\n\nImported content.', 'report.md');
    store().updateMarkdown('# Edited heading\n\nEdited content.');
    const emptyId = store().createDocument('', 'report.md');
    assert.notEqual(emptyId, importedId);
    for (const doc of before) {
      const kept = store().documents.find(item => item.id === doc.id);
      assert.equal(kept.title, doc.title);
      assert.equal(kept.markdown, doc.markdown);
    }
    const reloaded = clientModule('store/use-studio-store.ts', aliases).useStudioStore;
    reloaded.getState().hydrate();
    const imported = reloaded.getState().documents.find(doc => doc.id === importedId);
    assert.equal(imported.title, 'report.md');
    assert.equal(imported.markdown, '# Edited heading\n\nEdited content.');
    assert.equal(reloaded.getState().documents.find(doc => doc.id === emptyId).markdown, '');
    assert.equal(reloaded.getState().documents.find(doc => doc.id === emptyId).title, 'report.md');
    assert.equal(reloaded.getState().activeId, emptyId);
    assert.equal(storage.get('md_studio_draft'), '');
  });

  await t.test('share management survives reloads, stays out of copies, and can be removed', () => {
    const share = { id: 's'.repeat(22), ownerToken: 'o'.repeat(32), editToken: 'e'.repeat(32) };
    store().setDocumentShare(copyId, share);
    const reloaded = clientModule('store/use-studio-store.ts', aliases).useStudioStore;
    reloaded.getState().hydrate();
    assert.deepEqual(reloaded.getState().documents.find(doc => doc.id === copyId).share, share);
    const duplicateId = store().duplicateDocument(copyId);
    assert.equal(store().documents.find(doc => doc.id === duplicateId).share, undefined);
    store().setDocumentShare(copyId, undefined);
    assert.equal(JSON.parse(storage.get('md_studio_library')).documents.find(doc => doc.id === copyId).share, undefined);
  });
});
