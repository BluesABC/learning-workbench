import { Client } from 'pg';
import { execFileSync } from 'node:child_process';
export default async function setup() {
  const url = new URL(process.env.DATABASE_URL!);
  if (
    url.pathname !== '/learning_workbench_test' ||
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    throw new Error('拒绝操作非本地测试数据库');
  url.pathname = '/postgres';
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname=$1', [
      'learning_workbench_test',
    ]);
    if (!found.rowCount) await client.query('CREATE DATABASE learning_workbench_test');
  } finally {
    await client.end();
  }
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: process.env,
  });
}
