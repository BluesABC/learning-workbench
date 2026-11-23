'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { authClient } from '@/lib/auth/client';
import { Button } from '@/components/ui/button';
export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const registering = mode === 'register';
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);
    const data = new FormData(event.currentTarget);
    try {
      const credentials = {
        email: String(data.get('email')).trim(),
        password: String(data.get('password')),
      };
      const result = registering
        ? await authClient.signUp.email({ ...credentials, name: String(data.get('name')).trim() })
        : await authClient.signIn.email(credentials);
      if (result.error) {
        setError(
          registering ? '注册失败，请检查输入或使用其他邮箱。' : '登录失败，请检查邮箱和密码。',
        );
        return;
      }
      router.replace('/account');
      router.refresh();
    } catch {
      setError('网络暂时不可用，请稍后重试。');
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="mx-auto max-w-md rounded-3xl border border-stone-200 bg-white p-8">
      <h1 className="text-2xl font-semibold">{registering ? '创建学习账号' : '欢迎回来'}</h1>
      <p className="mt-3 text-sm text-stone-500">让每一次进步，都有自己的归属。</p>
      <form onSubmit={submit} className="mt-8 space-y-5">
        {registering && (
          <label className="block text-sm">
            昵称
            <input
              name="name"
              required
              minLength={1}
              maxLength={60}
              autoComplete="name"
              className="mt-2 block w-full rounded-xl border border-stone-300 p-3"
            />
          </label>
        )}
        <label className="block text-sm">
          邮箱
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            className="mt-2 block w-full rounded-xl border border-stone-300 p-3"
          />
        </label>
        <label className="block text-sm">
          密码
          <input
            name="password"
            type="password"
            required
            minLength={10}
            maxLength={128}
            autoComplete={registering ? 'new-password' : 'current-password'}
            aria-describedby="password-help"
            className="mt-2 block w-full rounded-xl border border-stone-300 p-3"
          />
        </label>
        <p id="password-help" className="text-xs text-stone-500">
          密码需为 10–128 个字符。
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? '正在处理…' : registering ? '注册' : '登录'}
        </Button>
      </form>
      <p className="mt-6 text-sm text-stone-500">
        {registering ? '已有账号？' : '还没有账号？'}
        <Link
          href={registering ? '/login' : '/register'}
          className="ml-2 text-emerald-800 underline"
        >
          {registering ? '前往登录' : '创建账号'}
        </Link>
      </p>
    </section>
  );
}
