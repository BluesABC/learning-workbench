import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/session';
import { findOwnedDocument } from '@/features/documents/service';
import { DocumentEditor } from '@/features/documents/editor';
export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const doc = await findOwnedDocument(id, user.id);
  if (!doc) notFound();
  return (
    <DocumentEditor
      initial={{ id: doc.id, title: doc.title, content: doc.content, version: doc.version }}
    />
  );
}
