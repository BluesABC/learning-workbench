import { requireUser } from '@/lib/auth/session';
import { Knowledge } from '@/features/knowledge/panel';
export default async function Page() {
  await requireUser();
  return <Knowledge />;
}
