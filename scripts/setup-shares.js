const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { neon } = require('@neondatabase/serverless');

const root = path.resolve(__dirname, '..');
for (const filename of ['.env.local', '.env']) {
  const location = path.join(root, filename);
  if (fs.existsSync(location)) dotenv.config({ path: location, quiet: true });
}

async function setup() {
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Set the server-only DATABASE_URL_UNPOOLED or DATABASE_URL in .env or .env.local before running database setup.');
  const sql = neon(connectionString);
  const statements = fs.readFileSync(path.join(root, 'db', 'shares.sql'), 'utf8').split(';').map(value => value.trim()).filter(Boolean);
  await sql.transaction(statements.map(statement => sql.query(statement)));
  await sql`SELECT id, revision FROM mailmark_shares LIMIT 0`;
  console.log('Neon sharing tables are ready. Existing shared documents were preserved.');
}

setup().catch(error => {
  const code = typeof error.code === 'string' ? ` (${error.code})` : '';
  console.error(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
    ? `Database setup failed${code}. Check the Neon connection, database permissions, and service status.`
    : error.message);
  process.exitCode = 1;
});
