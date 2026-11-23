import { snapshot } from '@/features/learning/service';
import type { State } from '@/features/learning/learning';
import { requireUser } from '@/lib/auth/session';
import { Learning } from '@/features/learning/learning';
export default async function TodayPage() {
  const user = await requireUser();
  const initialData: State = JSON.parse(JSON.stringify(await snapshot(user.id)));
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>你好，{user.name}</h1>
          <p>从一件具体的小事开始，留下今天的进步。</p>
        </div>
      </header>
      <Learning mode="today" initialData={initialData} />
    </>
  );
}
