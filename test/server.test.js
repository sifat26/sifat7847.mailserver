const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('server routes serve local assets, persist shares, reject invalid exports, and generate real DOCX', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mailmark-test-'));
  const originalDirectory = process.env.SHARES_DIR;
  const originalVercel = process.env.VERCEL;
  process.env.SHARES_DIR = directory;
  delete process.env.VERCEL;
  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(directory, { recursive: true, force: true });
    if (originalDirectory === undefined) delete process.env.SHARES_DIR;
    else process.env.SHARES_DIR = originalDirectory;
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const styles = await fetch(`${base}/api/export/styles`);
  assert.match(styles.headers.get('content-type'), /text\/css/);
  const css = await styles.text();
  assert.match(css, /data:font\/woff2;base64,/);
  assert.doesNotMatch(css, /url\(fonts\//);
  const post = (route, body) => fetch(`${base}${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  for (const route of ['/share/test', '/viewer/test', '/vendor/lz-string.js', '/vendor/qrcode.js', '/css/document.css']) {
    assert.equal((await fetch(base + route)).status, 200, route);
  }
  const saved = await post('/api/share', { markdown: '# Shared বাংলা', title: 'Shared' });
  assert.equal(saved.status, 200);
  const { id } = await saved.json();
  const response = await fetch(`${base}/api/share/${id}`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).document.markdown, '# Shared বাংলা');
  assert.ok(JSON.parse(fs.readFileSync(path.join(directory, 'shares.json'), 'utf8'))[id]);
  assert.equal((await fetch(`${base}/api/share/missing`)).status, 404);
  assert.equal((await post('/api/export/docx', { markdown: {} })).status, 400);
  assert.equal((await post('/api/export/docx', { markdown: 'x'.repeat(100001) })).status, 413);
  assert.equal((await post('/api/export/pdf', { html: '' })).status, 400);
  const word = await post('/api/export/docx', { title: 'বাংলা', markdown: '# Correct document' });
  assert.equal(word.status, 200);
  assert.match(word.headers.get('content-type'), /wordprocessingml/);
  assert.equal(Buffer.from(await word.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  process.env.VERCEL = '1';
  assert.equal((await post('/api/share', { markdown: '# Do not falsely persist' })).status, 503);
});
