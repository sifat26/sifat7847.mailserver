const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { sealData } = require('iron-session');
const { neon } = require('@neondatabase/serverless');
require('dotenv').config({ quiet: true });
const origin = process.argv[2] || 'http://localhost:3012';
const id = `vault-test-${randomUUID()}`;
async function main() {
  const secure = process.env.AUTH_URL.startsWith('https:');
  const token = await sealData({ user: { id, name: 'Vault test', email: 'vault-test@example.invalid' }, expiresAt: Date.now() + 600000 }, { password: process.env.AUTH_SECRET, ttl: 600 });
  const cookie = `${secure ? '__Host-' : ''}mailmark_session=${token}`;
  async function request(path, method = 'GET', body, authenticated = true) {
    const response = await fetch(origin + path, { method, headers: { ...(authenticated ? { Cookie: cookie } : {}), Origin: process.env.AUTH_URL, 'X-MailMark-Request': '1', 'Content-Type': 'application/json', Host: new URL(process.env.AUTH_URL).host }, body: body ? JSON.stringify(body) : undefined });
    return { response, body: await response.json() };
  }
  let file;
  try {
    assert.equal((await request('/api/vault', 'GET', undefined, false)).response.status, 401);
    const first = await request('/api/vault'); assert.equal(first.body.revision, 0);
    const data = { notes: [{ id: 'test-note', title: 'Sync test', folder: 'Tests', markdown: '# Test\n\n[[Linked]] #বাংলা' }], folders: ['Tests'] };
    const saved = await request('/api/vault', 'PUT', { revision: 0, data }); assert.equal(saved.response.status, 200);
    assert.deepEqual((await request('/api/vault')).body.data, data);
    assert.equal((await request('/api/vault', 'PUT', { revision: 0, data })).response.status, 409);
    const upload = await request('/api/vault-files', 'POST', { name: 'verification.txt', base64: Buffer.from('private attachment test').toString('base64') });
    assert.equal(upload.response.status, 201); file = upload.body.id;
    assert((await request('/api/vault-files')).body.files.some(item => item.id === file));
    const downloaded = await fetch(origin + '/api/vault-files?id=' + encodeURIComponent(file), { headers: { Cookie: cookie } });
    assert.equal(await downloaded.text(), 'private attachment test');
    assert.equal((await request('/api/vault-files?id=' + encodeURIComponent(file), 'GET', undefined, false)).response.status, 401);
    console.log('PASS: signed-out denial, private save/read, stale-revision conflict, attachment upload/list/download/access control.');
  } finally {
    if (file) assert.equal((await request('/api/vault-files?id=' + encodeURIComponent(file), 'DELETE')).response.status, 200);
    const sql = neon(process.env.DATABASE_URL);
    await sql`DELETE FROM mailmark_vaults WHERE owner_id = ${id}`;
    console.log('Disposable test vault and attachment removed.');
  }
}
main().catch(error => { console.error(error.name, error.message); process.exitCode = 1; });
