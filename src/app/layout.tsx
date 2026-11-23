import { AssistantDrawer } from '@/components/assistant-drawer';
import { Atmosphere } from '@/components/atmosphere';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Sprout, Bell, Leaf, ArrowUpRight, Sparkles } from 'lucide-react';
import { Navigation } from '@/components/navigation';
import { AccountLink } from '@/features/auth/account-link';
import './globals.css';
import './redesign.css';
import './nature.css';
import { WorkspaceTabs } from '@/components/workspace-tabs';
export const metadata: Metadata = {
  title: { default: '学习工作台', template: '%s · 学习工作台' },
  description: '给学习一点空间。计划、专注、阅读与同伴，让成长每天发生。',
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" data-scene="forest" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
          try {
            var scene = localStorage.getItem('learning-scene');
            if (['forest','rain','snow','paper'].includes(scene)) document.documentElement.dataset.scene = scene;
            document.documentElement.dataset.motion = localStorage.getItem('learning-motion') === 'paused' ? 'paused' : 'on';
          } catch {}
        `,
          }}
        />
      </head>
      <body>
        <div className="nature-stage" aria-hidden="true">
          <div className="nature-photo" />
          <div className="nature-shade" />
          <div className="nature-mist" />
          <div className="nature-rain" />
        </div>
        <a href="#main" className="skip-link">
          跳到主要内容
        </a>
        <div className="app-shell">
          <aside className="app-sidebar">
            <Link href="/" className="brand">
              <span className="brand-symbol">
                <Sprout size={26} aria-hidden="true" />
              </span>
              <span>
                <strong>学习工作台</strong>
                <small>GROW AT YOUR OWN PACE</small>
              </span>
            </Link>
            <Navigation />
            <div className="sidebar-bottom">
              <div className="sidebar-note">
                <span className="note-orbit">
                  <Leaf size={28} />
                </span>
                <p>
                  慢慢来，
                  <br />
                  每一步都算数。
                </p>
                <small>MAKE ROOM FOR GROWTH</small>
              </div>
              <Link href="/assistant" className="sidebar-ai">
                <Sparkles size={17} />
                遇到难题，问问 AI
                <ArrowUpRight size={16} />
              </Link>
            </div>
          </aside>
          <div className="app-workspace">
            <header className="workspace-topbar">
              <Link href="/" className="workspace-home">
                <Sprout size={23} aria-hidden="true" />
                <span>学习工作台</span>
              </Link>
              <WorkspaceTabs />
              <span className="workspace-caption">
                <i />
                我的学习空间 <span>/ 一点一滴，慢慢生长</span>
              </span>
              <div className="topbar-actions">
                <Atmosphere />
                <Link href="/notifications" aria-label="通知" className="notification-link">
                  <Bell size={19} />
                  <span className="notification-dot" />
                </Link>
                <span className="topbar-divider" />
                <AccountLink />
              </div>
            </header>
            <main id="main" className="workspace-main">
              {children}
            </main>
            <footer className="workspace-footer">
              <span>Learning Workbench</span>
              <span>
                给每一份努力，留一个位置。
                <Sprout size={14} />
              </span>
            </footer>
          </div>
        </div>
        <AssistantDrawer />
      </body>
    </html>
  );
}
