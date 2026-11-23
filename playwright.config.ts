import { defineConfig, devices } from '@playwright/test';
import 'dotenv/config';
const source = process.env.DATABASE_URL;
if (!source) throw new Error('请配置 DATABASE_URL');
const database = new URL(source);
if (!['localhost', '127.0.0.1'].includes(database.hostname))
  throw new Error('浏览器测试仅允许本地测试数据库');
database.pathname = '/learning_workbench_test';
process.env.DATABASE_URL = database.toString();
process.env.BETTER_AUTH_URL = 'http://127.0.0.1:3100';
process.env.AI_API_KEY = 'local-protocol-fixture';
process.env.AI_BASE_URL = 'http://127.0.0.1:3201/v1';
process.env.AI_MODEL = 'test-model';
process.env.AI_BACKUP_MODEL = 'test-backup';
process.env.EMBEDDING_API_KEY = 'local-protocol-fixture';
process.env.EMBEDDING_BASE_URL = 'http://127.0.0.1:3201/v1';
process.env.EMBEDDING_MODEL = 'test-embedding';
export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/setup.ts',
  fullyParallel: true,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: [
    {
      command: 'node tests/support/model-server.mjs',
      url: 'http://127.0.0.1:3201/health',
      reuseExistingServer: false,
    },
    {
      command: 'npm run start -- --hostname 127.0.0.1 --port 3100',
      url: 'http://127.0.0.1:3100',
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
