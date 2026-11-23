import { requireUser } from '@/lib/auth/session';
import { SignOut } from '@/features/auth/sign-out';
export default async function AccountPage() {
  const user = await requireUser();
  return (
    <section className="mx-auto max-w-lg rounded-3xl border border-stone-200 bg-white p-8">
      <h1 className="text-2xl font-semibold">我的账号</h1>
      <dl className="my-8 space-y-4">
        <div>
          <dt className="text-sm text-stone-500">昵称</dt>
          <dd>{user.name}</dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">邮箱</dt>
          <dd>{user.email}</dd>
        </div>
      </dl>
      <SignOut />
    </section>
  );
}
