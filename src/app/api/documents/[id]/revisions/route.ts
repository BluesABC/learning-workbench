import { documentRequest } from '@/features/documents/http';
import { revisions } from '@/features/documents/service';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return documentRequest(request, false, (userId) => revisions(id, userId));
}
