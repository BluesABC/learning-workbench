import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { toString } from 'mdast-util-to-string';
import type { Root, RootContent, ListItem } from 'mdast';
export type ImportedTask = {
  title: string;
  done: boolean;
  dueOn: string | null;
  priority: 'normal' | 'high' | 'low';
};
export function parsePlanMarkdown(markdown: string, filename: string) {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root;
  const heading = tree.children.find((n) => n.type === 'heading' && n.depth === 1);
  const title =
    (heading ? toString(heading) : filename.replace(/\.(md|markdown)$/i, ''))
      .trim()
      .slice(0, 120) || '导入的学习计划';
  const checked: ImportedTask[] = [];
  const selected: ImportedTask[] = [];
  const fallback: ImportedTask[] = [];
  let taskDepth: number | null = null;
  function itemText(item: ListItem) {
    return item.children
      .filter((n) => n.type !== 'list' && n.type !== 'code')
      .map((n) => toString(n))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function visit(node: RootContent | ListItem) {
    if (node.type === 'list') {
      for (const item of node.children) {
        const text = itemText(item);
        if (text) {
          const date = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
          const valid =
            date &&
            !Number.isNaN(Date.parse(date)) &&
            new Date(date).toISOString().slice(0, 10) === date
              ? date
              : null;
          const task: ImportedTask = {
            title: text.slice(0, 160),
            done: item.checked === true,
            dueOn: valid,
            priority: 'normal',
          };
          fallback.push(task);
          if (taskDepth !== null) selected.push(task);
          if (typeof item.checked === 'boolean') checked.push(task);
        }
        for (const child of item.children) if (child.type === 'list') visit(child);
      }
    }
  }
  for (const node of tree.children) {
    if (node.type === 'heading') {
      const isTask =
        node.depth > 1 &&
        /任务|安排|阶段|进度|第.{0,8}[天周]|day\s*\d|week\s*\d|tasks?|todo/i.test(toString(node));
      if (isTask) taskDepth = taskDepth === null ? node.depth : Math.min(taskDepth, node.depth);
      else if (taskDepth !== null && node.depth <= taskDepth) taskDepth = null;
    }
    if (node.type === 'list') visit(node);
  }
  const tasks = checked.length ? checked : selected.length ? selected : fallback;
  return {
    title,
    tasks: tasks.slice(0, 80),
    totalTasks: tasks.length,
    method: checked.length ? '从勾选清单提取' : selected.length ? '从任务章节提取' : '从列表提取',
    truncated: tasks.length > 80,
  };
}
