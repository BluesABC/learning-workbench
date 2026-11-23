import Link from 'next/link';
export default function NotFound() {
  return (
    <section className="py-20 text-center">
      <p className="text-sm text-stone-500">404</p>
      <h1 className="mt-4 text-3xl font-semibold">这一页还没有留下足迹</h1>
      <Link href="/" className="mt-8 inline-block text-emerald-800 underline underline-offset-4">
        返回今天
      </Link>
    </section>
  );
}
