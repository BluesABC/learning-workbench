import { documentRequest } from '@/features/documents/http';
import { DocumentError, findOwnedDocument, saveDocument } from '@/features/documents/service';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  return documentRequest(request, false, async (userId) => {
    const doc = await findOwnedDocument(id, userId);
    if (!doc) throw new DocumentError(404, '资料不存在');
    return doc;
  });
}
export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  return documentRequest(request, true, async (userId) =>
    saveDocument(id, userId, await request.json()),
  );
}
