'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Sun,
  Route,
  BookOpen,
  MessagesSquare,
  Library,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
const groups = [
  {
    label: '我的学习空间',
    items: [
      { href: '/today', label: '今天', icon: Sun },
      { href: '/plans', label: '计划', icon: Route },
      { href: '/documents', label: '资料', icon: BookOpen },
    ],
  },
  {
    label: '一起成长',
    items: [
      { href: '/chat', label: '聊天室', icon: MessagesSquare },
      { href: '/knowledge', label: '知识库', icon: Library },
      { href: '/assistant', label: 'AI 助手', icon: Sparkles },
    ],
  },
];
export function Navigation() {
  const path = usePathname();
  return (
    <nav aria-label="主导航" className="side-navigation">
      {groups.map((group) => (
        <div className="nav-group" key={group.label}>
          <p className="nav-group-label">{group.label}</p>
          {group.items.map(({ href, label, icon: Icon }) => {
            const active = path === href || (href !== '/' && path.startsWith(href + '/'));
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={active ? 'side-link active' : 'side-link'}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{label}</span>
                {active && <ArrowUpRight size={15} className="nav-arrow" aria-hidden="true" />}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
