import { test, expect } from '@playwright/test';
import { modelConfig } from '../../src/lib/ai/config';
test('GPT 空配置保持禁用，填入标准变量后使用官方地址', () => {
  expect(modelConfig({}).configured).toBe(false);
  const c = modelConfig({ OPENAI_API_KEY: 'test-only', OPENAI_MODEL: 'test-gpt' });
  expect(c.configured).toBe(true);
  expect(c.baseURL).toBe('https://api.openai.com/v1');
  expect(c.model).toBe('test-gpt');
});
test('兼容现有 AI 配置、拒绝无效地址与缺失模型', () => {
  expect(
    modelConfig({ AI_API_KEY: 'test', AI_MODEL: 'model', AI_BASE_URL: 'http://127.0.0.1:3201/v1/' })
      .baseURL,
  ).toBe('http://127.0.0.1:3201/v1');
  expect(modelConfig({ OPENAI_API_KEY: 'test' }).configured).toBe(false);
  expect(
    modelConfig({ OPENAI_API_KEY: 'test', OPENAI_MODEL: 'model', OPENAI_BASE_URL: 'invalid' })
      .configured,
  ).toBe(false);
});
