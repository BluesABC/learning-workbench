import 'dotenv/config';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const source = new URL(process.env.DATABASE_URL!);
if (!['localhost', '127.0.0.1'].includes(source.hostname)) throw Error('仅验证本地数据库');
const name = 'learning_workbench_verify_' + randomUUID().replaceAll('-', '');
const admin = new URL(source);
admin.pathname = '/postgres';
const db = new Client({ connectionString: admin.toString() });
await db.connect();
let created = false;
try {
  await db.query(`CREATE DATABASE "${name}"`);
  created = true;
  source.pathname = '/' + name;
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: source.toString() },
    stdio: 'inherit',
  });
  console.log('全新数据库迁移验证通过');
} finally {
  if (created) await db.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await db.end();
}
