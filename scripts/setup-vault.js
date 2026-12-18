const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { neon } = require('@neondatabase/serverless');
const root = path.resolve(__dirname, '..');
for (const file of ['.env.local', '.env']) dotenv.config({ path: path.join(root, file), quiet: true });
async function setup() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error('Database configuration missing');
  const sql = neon(url);
  const statements = fs.readFileSync(path.join(root, 'db', 'vault.sql'), 'utf8').split(';').map(s => s.trim()).filter(Boolean);
  await sql.transaction(statements.map(statement => sql.query(statement)));
  console.log('Private vault schema ready. Existing data preserved.');
}
setup().catch(error => { console.error('Vault setup failed:', error.code || error.name); process.exitCode = 1; });
