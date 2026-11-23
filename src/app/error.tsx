'use client';
import { Button } from '@/components/ui/button';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="py-20 text-center">
      <h1 className="text-2xl font-semibold">暂时没能打开这一页</h1>
      <p className="my-5 text-stone-500">请稍后重试，你可以继续访问其他页面。</p>
      <Button onClick={reset}>重新加载</Button>
    </section>
  );
}
