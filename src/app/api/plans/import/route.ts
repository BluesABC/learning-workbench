import { documentRequest } from '@/features/documents/http';
import { DocumentError } from '@/features/documents/service';
import { previewPlan, confirmPlan } from '@/features/plans/import-service';
export function POST(request: Request) {
  return documentRequest(request, true, async (userId) => {
    if (Number(request.headers.get('content-length') || 0) > 1100000)
      throw new DocumentError(400, '文档最多 1 MB');
    const file = (await request.formData()).get('file');
    if (!(file instanceof File)) throw new DocumentError(400, '请选择 Markdown 文件');
    return previewPlan(userId, file);
  });
}
export function PATCH(request: Request) {
  return documentRequest(request, true, async (userId) =>
    confirmPlan(userId, await request.json()),
  );
}
