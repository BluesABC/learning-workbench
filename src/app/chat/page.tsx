import { requireUser } from '@/lib/auth/session';
import { ChatRoom } from '@/features/chat/room';
export default async function Page() {
  await requireUser();
  return (
    <section className="chat-screen" aria-label="学习聊天室">
      <h1 className="sr-only">学习聊天室</h1>
      <ChatRoom />
    </section>
  );
}
