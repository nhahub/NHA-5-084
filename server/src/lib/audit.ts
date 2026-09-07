import type { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

export interface AuditInput {
  actorId?: number | null;
  actorName?: string | null;
  action: string;
  entity?: string | null;
  entityId?: number | null;
  detail?: Prisma.InputJsonValue | null;
  ip?: string | null;
}

// سجل التدقيق "أفضل مجهود" — فشل التسجيل لا يوقف العملية التجارية إطلاقًا
export async function audit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorName: input.actorName ?? null,
        action: input.action,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
        detail: (input.detail ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: input.ip ?? null,
      },
    });
  } catch (err) {
    console.error('[audit] فشل تسجيل الحدث:', err);
  }
}