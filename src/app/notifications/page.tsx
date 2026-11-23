import { requireUser } from '@/lib/auth/session';
import { Assistant } from '@/features/assistant/panel';
export default async function Page() {
  await requireUser();
  return <Assistant mode="notifications" />;
}
