const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

test('send route requires same-origin identity and operator allowlist before reaching SMTP backend', async t => {
  let user; let origin = true; let called = 0;
  class AuthError extends Error { constructor() { super('Origin denied'); this.status = 403; } }
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/pages/api/send.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(name => name === '../../../server' ? (_req, res) => { assert.equal(res.locals.mailAuthorized, true); called++; } : { AuthError, requireSameOrigin() { if (!origin) throw new AuthError(); }, readSession: async () => ({ user }) }, module, module.exports);
  const handler = module.exports.default;
  const previous = { MAIL_USER: process.env.MAIL_USER, MAIL_ALLOWED_SENDERS: process.env.MAIL_ALLOWED_SENDERS };
  process.env.MAIL_USER = 'operator@example.com'; delete process.env.MAIL_ALLOWED_SENDERS;
  t.after(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  async function request(method = 'POST') { const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } }; await handler({ method }, res); return res; }
  assert.equal((await request('GET')).code, 405);
  assert.equal((await request()).code, 401);
  user = { email: 'other@example.com' }; assert.equal((await request()).code, 403);
  user = { email: 'operator@example.com' }; origin = false; assert.equal((await request()).code, 403);
  assert.equal(called, 0);
  origin = true; await request(); assert.equal(called, 1);
  process.env.MAIL_ALLOWED_SENDERS = 'allowed@example.com'; assert.equal((await request()).code, 403);
  user = { email: 'ALLOWED@example.com' }; await request(); assert.equal(called, 2);
});

test('legacy mail bypass is denied; authorized input is validated and delivery errors stay private', async t => {
  const nodemailer = require('nodemailer');
  let messages = []; let fail = false;
  t.mock.method(nodemailer, 'createTransport', () => ({ async sendMail(options) { if (fail) throw new Error('secret-provider-detail'); messages.push(options); return { messageId: 'mock-id', accepted: [options.to] }; } }));
  t.mock.method(console, 'error', () => {});
  const os = require('node:os');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mailmark-mail-test-'));
  const previousShares = process.env.SHARES_DIR; process.env.SHARES_DIR = directory;
  t.after(() => { fs.rmSync(directory, { recursive: true, force: true }); if (previousShares === undefined) delete process.env.SHARES_DIR; else process.env.SHARES_DIR = previousShares; });
  const app = require('express')();
  app.use((req, res, next) => { if (req.headers['x-test-authorized'] === '1') res.locals.mailAuthorized = true; next(); });
  app.use(require('../server'));
  const previous = { MAIL_USER: process.env.MAIL_USER, MAIL_PASS: process.env.MAIL_PASS };
  process.env.MAIL_USER = 'operator@example.com'; process.env.MAIL_PASS = 'mock-only';
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  const base = 'http://127.0.0.1:' + server.address().port;
  const valid = { to: 'recipient@example.com', subject: 'Test only', html: '<p>Mocked</p>' };
  const post = (route, body, authorized = false) => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(authorized ? { 'X-Test-Authorized': '1' } : {}) }, body: JSON.stringify(body) });
  for (const route of ['/send', '/api/send']) assert.equal((await post(route, valid)).status, 403);
  assert.equal(messages.length, 0);
  for (const body of [{ ...valid, subject: 'Injected\r\nHeader' }, { ...valid, to: 'invalid' }, { ...valid, cc: {} }, { ...valid, html: {} }, { ...valid, subject: 'x'.repeat(201) }, { ...valid, to: Array(21).fill('a@example.com').join(',') }]) assert.equal((await post('/api/send', body, true)).status, 400);
  assert.equal(messages.length, 0);
  assert.equal((await post('/api/send', valid, true)).status, 200); assert.equal(messages.length, 1);
  fail = true; const failed = await post('/api/send', valid, true); assert.equal(failed.status, 500); assert(!JSON.stringify(await failed.json()).includes('secret-provider-detail'));
});
