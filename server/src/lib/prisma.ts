import { Prisma, PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

/**
 * معاملة بريزما مع إعادة محاولة واحدة عند فشل بدء المعاملة تحت الضغط
 * (P2028: Unable to start a transaction) — يحوّل فشلًا مبكرًا عابرًا لنجاح.
 */
export async function resilientTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  opts: { maxWait?: number; timeout?: number } = {},
): Promise<T> {
  try {
    return await prisma.$transaction(fn, { maxWait: opts.maxWait ?? 5000, timeout: opts.timeout ?? 30000 });
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === 'P2028') {
      return prisma.$transaction(fn, { maxWait: opts.maxWait ?? 5000, timeout: opts.timeout ?? 30000 });
    }
    throw err;
  }
}