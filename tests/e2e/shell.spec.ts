import { test, expect } from '@playwright/test';
test('独立开始页、开始使用和功能标题栏跳转', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.landing')).toBeVisible();
  await expect(page.locator('.app-sidebar')).not.toBeVisible();
  await page.getByRole('link', { name: '开始使用' }).click();
  await expect(page).toHaveURL(/\/login$/);
  const nav = page.getByRole('navigation', { name: '功能导航' });
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: '学习资料', exact: true }).click();
  await expect(page).toHaveURL(/\/documents$/);
  await expect(nav.getByRole('link', { name: '学习资料', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('不存在的页面提供返回入口', async ({ page }) => {
  const response = await page.goto('/missing-page');
  expect(response?.status()).toBe(404);
  await page.getByRole('link', { name: '返回今天' }).click();
  await expect(page).toHaveURL('/');
});
test('键盘可跳过导航', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: '跳到主要内容' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

test('雨天照片、动效暂停与偏好刷新恢复', async ({ page }) => {
  await page.goto('/documents');
  await page.getByText('氛围', { exact: true }).click();
  await page.getByLabel('场景', { exact: true }).selectOption('rain');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'rain');
  expect(
    await page.locator('.nature-photo').evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('/scenes/rain.jpg');
  await page.getByRole('button', { name: '暂停场景动效' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'paused');
  await page.reload();
  await page.getByText('氛围', { exact: true }).click();
  await expect(page.getByLabel('场景', { exact: true })).toHaveValue('rain');
  await expect(page.getByRole('button', { name: '开启场景动效' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.getByRole('button', { name: '开启场景动效' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await page.locator('.nature-photo').evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none');
});

test('保存的场景在页面脚本加载前生效', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('learning-scene', 'rain');
    localStorage.setItem('learning-motion', 'paused');
  });
  await page.route('**/*.js*', (route) => route.abort());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'rain');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'paused');
  expect(
    await page.locator('.nature-photo').evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('/scenes/rain.jpg');
});
