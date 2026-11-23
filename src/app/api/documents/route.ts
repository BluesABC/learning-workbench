import { documentRequest } from '@/features/documents/http';
import { createDocument, listDocuments } from '@/features/documents/service';
export function GET(request: Request) {
  return documentRequest(request, false, listDocuments);
}
export function POST(request: Request) {
  return documentRequest(request, true, async (userId) =>
    createDocument(userId, await request.json()),
  );
}
