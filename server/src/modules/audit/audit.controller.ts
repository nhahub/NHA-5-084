import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';

function serializeLog(l: {
  id: bigint;
  actorId: number | null;
  actorName: string | null;
  action: string;
  entity: string | null;
  entityId: number | null;
  detail: unknown;
  ip: string | null;
  createdAt: Date;
}) {
  return {
    id: l.id.toString(),
    actorId: l.actorId,
    actorName: l.actorName,
    action: l.action,
    entity: l.entity,
    entityId: l.entityId,
    detail: l.detail,
    ip: l.ip,
    createdAt: l.createdAt.toISOString(),
  };
}

export async function listAuditLogs(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, Math.trunc(Number(req.query.page ?? 1)) || 1);
  const limit = Math.min(200, Math.max(1, Math.trunc(Number(req.query.limit ?? 50)) || 50));
  const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
  const actorId = typeof req.query.actorId === 'string' && req.query.actorId ? Number(req.query.actorId) : undefined;

  const where = {
    ...(action ? { action } : {}),
    ...(Number.isInteger(actorId) && actorId ? { actorId } : {}),
  };

  const [total, logs] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  res.json({
    items: logs.map(serializeLog),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}