import { test, expect } from '@playwright/test';
import { parsePlanMarkdown } from '../../src/features/plans/markdown';
test('任务章节涵盖嵌套小标题，退出章节后排除资料列表', () => {
  const p = parsePlanMarkdown(
    '# 嵌套任务计划\n\n## 任务\n### 阅读\n- 第一章\n### 练习\n- 泛型练习\n## 资料\n- 参考链接\n',
    'plan.md',
  );
  expect(p.tasks.map((t) => t.title)).toEqual(['第一章', '泛型练习']);
  expect(p.method).toBe('从任务章节提取');
});
test('清单优先，保留完成状态，并排除代码块中的假任务', () => {
  const p = parsePlanMarkdown(
    '# 清单\n- [x] 环境准备\n- [ ] 阅读文档\n```md\n- [ ] 不应导入\n```\n- 普通资料',
    'plan.md',
  );
  expect(p.tasks.map((t) => [t.title, t.done])).toEqual([
    ['环境准备', true],
    ['阅读文档', false],
  ]);
});
test('日期校验及大计划截断明确返回，不生成无效日期', () => {
  const p = parsePlanMarkdown(
    Array.from(
      { length: 85 },
      (_, i) => `- [ ] 任务${i} ${i === 0 ? '2026-02-30' : '2028-02-29'}`,
    ).join('\n'),
    'plan.md',
  );
  expect(p.tasks).toHaveLength(80);
  expect(p.totalTasks).toBe(85);
  expect(p.truncated).toBe(true);
  expect(p.tasks[0].dueOn).toBe(null);
  expect(p.tasks[1].dueOn).toBe('2028-02-29');
});
