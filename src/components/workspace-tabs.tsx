'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
const links = [
  ['/today', '今天'],
  ['/plans', '学习计划'],
  ['/documents', '学习资料'],
  ['/chat', '聊天室'],
  ['/knowledge', '知识库'],
  ['/assistant', '学习助手'],
];
export function WorkspaceTabs() {
  const path = usePathname();
  if (path === '/') return null;
  return (
    <nav className="workspace-tabs" aria-label="功能导航">
      {links.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href || path.startsWith(href + '/') ? 'page' : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
