import { Server as SocketServer } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import type { Role } from '@prisma/client';
import { verifyAccessToken } from './jwt.js';
import { prisma } from './prisma.js';
import { isAllowedOrigin } from '../config/origins.js';

export interface SocketUser {
  id: number;
  role: Role;
}

let io: SocketServer | null = null;

export function initSocket(httpServer: HttpServer): SocketServer {
  io = new SocketServer(httpServer, {
    cors: { origin: (origin, cb) => cb(null, isAllowedOrigin(origin)), credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('unauthorized'));

      const payload = verifyAccessToken(token);
      const user = await prisma.user.findUnique({ where: { id: Number(payload.sub) } });
      if (!user) {
        return next(new Error('unauthorized'));
      }
      if (user.isActive === false) {
        return next(new Error('unauthorized'));
      }
      if (payload.ver !== user.tokenVersion) {
        return next(new Error('unauthorized'));
      }

      // For new schema: user has branchId, admins get all branches
      const branchIds: number[] = user.role === 'ADMIN'
        ? (await prisma.branch.findMany({ select: { id: true } })).map(b => b.id)
        : user.branchId ? [user.branchId] : [];

      socket.data.user = { id: user.id, role: user.role } satisfies SocketUser;
      socket.data.branchIds = branchIds;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const { user } = socket.data as { user: SocketUser; branchIds: number[] };

    let branchIds = socket.data.branchIds as number[];
    if (user.role === 'ADMIN') {
      const all = await prisma.branch.findMany({ select: { id: true } });
      branchIds = all.map((b) => b.id);
      socket.data.branchIds = branchIds;
    }

    for (const bid of branchIds) socket.join(`branch:${bid}`);
    socket.join(`role:${user.role}`);

    socket.emit('socket:connected', { branchIds });
    console.log(`⚡ socket connected: user#${user.id} (${user.role}) rooms=[${branchIds.join(',')}]`);

    socket.on('admin:joinAll', async () => {
      if (user.role !== 'ADMIN') return;
      const all = await prisma.branch.findMany({ select: { id: true } });
      const ids = all.map((b) => b.id);
      for (const bid of ids) socket.join(`branch:${bid}`);
      socket.data.branchIds = ids;
      socket.emit('socket:rooms', { branchIds: ids });
    });
  });

  return io;
}

export function getIo(): SocketServer {
  if (!io) throw new Error('Socket.IO not initialized');
  return io;
}

export function emitToBranch(branchId: number, event: string, data: unknown): void {
  getIo().to(`branch:${branchId}`).emit(event, { branchId, ...(data as object) });
}

export function emitToAdmins(event: string, data: unknown): void {
  getIo().to('role:ADMIN').emit(event, data);
}