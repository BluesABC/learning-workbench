import { test, expect } from '@playwright/test';
import { explicitPreferences } from '../../src/features/assistant/preferences';
test('明确画像、最新偏好及假设排除', () => {
  expect(explicitPreferences('我喜欢上午背单词')).toContainEqual({
    prefix: '学习时段偏好：',
    content: '学习时段偏好：上午背单词',
  });
  expect(explicitPreferences('我下午容易分心')).toContainEqual({
    prefix: '专注干扰因素：',
    content: '专注干扰因素：下午容易分心',
  });
  expect(explicitPreferences('我喜欢上午学习。现在改在晚上学习')).toContainEqual({
    prefix: '学习时段偏好：',
    content: '学习时段偏好：晚上学习',
  });
  expect(explicitPreferences('如果我喜欢上午背单词')).toEqual([]);
  expect(explicitPreferences('不要记住我喜欢上午学习')).toEqual([]);
  expect(explicitPreferences('我目标是考研')).toContainEqual({
    prefix: '学习目标：',
    content: '学习目标：考研',
  });
});
