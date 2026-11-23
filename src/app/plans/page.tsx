import { snapshot } from '@/features/learning/service';
import type { State } from '@/features/learning/learning';
import { UploadCloud } from 'lucide-react';
import { requireUser } from '@/lib/auth/session';
import { Learning } from '@/features/learning/learning';
export default async function PlansPage() {
  const user = await requireUser();
  const initialData: State = JSON.parse(JSON.stringify(await snapshot(user.id)));
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">TURN YOUR GOALS INTO SMALL STEPS</p>
          <h1>
            学习计划<span className="heading-dot">.</span>
          </h1>
          <p>不止是写下目标，更是知道下一步该往哪里走。</p>
        </div>
        <a href="#plan-import" className="outline-button">
          <UploadCloud size={17} />
          导入 Markdown
        </a>
      </div>
      <Learning mode="plans" initialData={initialData} />
    </>
  );
}
