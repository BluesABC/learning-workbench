'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Sparkles } from 'lucide-react';
const Assistant = dynamic(() => import('@/features/assistant/panel').then((m) => m.Assistant), {
  loading: () => <p role="status">正在打开学习助手…</p>,
});
export function AssistantDrawer() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const documentId = pathname.startsWith('/documents/') ? pathname.split('/')[2] : undefined;
  if (pathname === '/assistant') return null;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        aria-label="打开 AI 侧栏"
        className="ai-float"
      >
        <Sparkles size={16} aria-hidden="true" /> AI 学习助手
      </button>
      <dialog
        aria-label="AI 学习侧栏"
        ref={dialog}
        onClose={() => setOpen(false)}
        className="ai-drawer"
      >
        <div className="ai-drawer-top">
          <Link href="/assistant" className="text-sm text-emerald-800 underline">
            打开完整助手页面
          </Link>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="rounded border border-stone-300 px-4 py-2 text-sm"
          >
            关闭侧栏
          </button>
        </div>
        {open && <Assistant documentId={documentId} />}
      </dialog>
    </>
  );
}
