import Link from 'next/link';
import { ArrowUpRight, Sprout, Check, BookOpen, Headphones } from 'lucide-react';
export default function StartPage() {
  return (
    <div className="landing">
      <header className="landing-nav">
        <Link href="/" className="landing-brand">
          <Sprout size={27} />
          学习工作台
        </Link>
        <span>给专注，留一片自己的天地</span>
        <Link href="/login">
          登录账号 <ArrowUpRight size={15} />
        </Link>
      </header>
      <section className="landing-body">
        <div className="landing-intro">
          <p className="landing-label">在自然里，找回自己的节奏</p>
          <h1>
            把时间，
            <br />
            留给想成为的自己。
          </h1>
          <p className="landing-description">
            一份清晰的学习计划，一段不被打扰的专注。
            <br />
            在雨林与雨声之间，让每一天的成长慢慢发生。
          </p>
          <Link href="/today" className="landing-start">
            开始使用 <ArrowUpRight size={22} />
          </Link>
          <span className="landing-hint">计划 · 专注 · 笔记 · 同行</span>
        </div>
        <aside className="landing-window">
          <div className="landing-window-top">
            <span>
              <i />
              我的专注空间
            </span>
            <Headphones size={19} />
          </div>
          <div className="landing-clock">
            <span>此刻，只做一件事</span>
            <strong>25:00</strong>
            <p>给一个小目标，完整的注意力</p>
          </div>
          <div className="landing-note">
            <Check size={19} />
            <div>
              <strong>把今天学到的，变成自己的理解</strong>
              <span>阅读一个章节，记下一点收获</span>
            </div>
          </div>
          <footer>
            <BookOpen size={17} />
            <span>每一次认真，都算数。</span>
          </footer>
        </aside>
      </section>
      <footer className="landing-bottom">
        <span>一点点积累，也能走很远。</span>
        <span>属于你的学习空间</span>
      </footer>
    </div>
  );
}
