import 'server-only';
import { db } from '@/lib/db/runtime';
import { legacyPlanProposal, planProposal, scheduleError, documentProposal } from './schemas';
import { DocumentError } from '@/features/documents/service';
export async function acceptProposal(id: string, userId: string) {
  return db.$transaction(async (tx) => {
    const proposal = await tx.proposal.findFirst({ where: { id, userId } });
    if (!proposal) throw new DocumentError(404, '草案不存在');
    const claimed = await tx.proposal.updateMany({
      where: { id, userId, status: 'pending' },
      data: { status: 'accepted' },
    });
    if (!claimed.count) throw new DocumentError(409, '该草案已经处理');
    if (proposal.kind === 'plan') {
      const scheduled = planProposal.safeParse(proposal.payload);
      if (scheduled.success) {
        const plan = scheduled.data;
        const error = scheduleError(plan);
        if (error) throw new DocumentError(400, error);
        return tx.plan.create({
          data: {
            userId,
            title: plan.title,
            description: `${plan.startOn} ～ ${plan.endOn} · 每日最多 ${plan.dailyMinutes} 分钟`,
            markdown: [
              ...plan.assumptions.map((note) => `- 假设：${note}`),
              ...plan.tasks.map(
                (task) =>
                  `- ${task.dueOn} · ${task.phase} · ${task.minutes} 分钟 · ${task.title}。完成标准：${task.doneWhen}`,
              ),
            ].join('\n'),
            tasks: { create: plan.tasks.map(({ title, dueOn }) => ({ title, dueOn })) },
          },
        });
      }
      const p = legacyPlanProposal.parse(proposal.payload);
      return tx.plan.create({
        data: { userId, title: p.title, tasks: { create: p.tasks.map((title) => ({ title })) } },
      });
    }
    if (proposal.kind === 'document') {
      const p = documentProposal.parse(proposal.payload);
      const doc = await tx.document.findFirst({ where: { id: p.id, userId } });
      if (!doc) throw new DocumentError(404, '文档不存在');
      const updated = await tx.document.updateMany({
        where: { id: p.id, userId, version: p.version },
        data: { title: p.title, content: p.content, version: { increment: 1 } },
      });
      if (!updated.count) throw new DocumentError(409, '文档已更新，请重新生成草案');
      await tx.documentRevision.createMany({
        data: [
          { documentId: p.id, version: doc.version, title: doc.title, content: doc.content },
          { documentId: p.id, version: p.version + 1, title: p.title, content: p.content },
        ],
        skipDuplicates: true,
      });
      return { id: p.id };
    }
    throw new DocumentError(400, '未知草案');
  });
}
