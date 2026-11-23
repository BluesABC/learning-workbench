'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
export function CreateDocument() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  return (
    <div>
      <Button
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError('');
          try {
            const r = await fetch('/api/documents', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ title: '未命名文档', content: '' }),
            });
            const data = await r.json();
            if (!r.ok) throw Error(data.error);
            router.push(`/documents/${data.id}`);
          } catch (e) {
            setError(e instanceof Error ? e.message : '新建失败');
            setPending(false);
          }
        }}
      >
        {pending ? '正在创建…' : '新建文档'}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
