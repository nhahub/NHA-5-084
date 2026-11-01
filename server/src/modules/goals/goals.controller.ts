import type { Request, Response } from 'express';
import { ExpenseType, Prisma, prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { emitToBranch, emitToAdmins } from '../../lib/socket.js';
import { fmtDate, nextDue, overdueDays, paymentLateInfo, advanceMonthlyCycle, parseDate, goalLogicNote } from '../../lib/goalLogic.js';
import { serializeExpense } from '../expenses/expenses.controller.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

interface LastPaymentInfo {
  id: number;
  amount: number;
  paidAt: Date;
  isLate: boolean;
  lateDays: number;
  note: string | null;
}

type GoalClassification = 'ongoing' | 'late_now' | 'completed_ontime' | 'completed_late';

function classifyGoal(g: any, history: ReturnType<typeof serializeHistory> | null): {
  classification: GoalClassification;
  dueDate: string;
  isLateNow: boolean;
  lateDays: number;
  completedOnTime: boolean | null;
  completionMonth: string | null;
} {
  const dueDate = fmtDateStr(g.cycleEnd);
  if (g.status !== 'ACTIVE') {
    const completedOnTime = history ? !history.wasLate : true;
    return {
      classification: completedOnTime ? 'completed_ontime' : 'completed_late',
      dueDate,
      isLateNow: false,
      lateDays: history?.lateDays ?? 0,
      completedOnTime,
      completionMonth: history ? String(history.completedAt).slice(0, 7) : null,
    };
  }
  const lateNow = fmtDate(new Date()) > dueDate;
  return {
    classification: lateNow ? 'late_now' : 'ongoing',
    dueDate,
    isLateNow: lateNow,
    lateDays: lateNow ? overdueDays(new Date(), parseDate(dueDate)) : 0,
    completedOnTime: null,
    completionMonth: null,
  };
}

function serializeGoal(g: any, funded: number, lastPayment: LastPaymentInfo | null, history: ReturnType<typeof serializeHistory> | null = null) {
  const target = g.targetAmount.toNumber();
  const remaining = Math.max(0, target - funded);
  const percentage = target > 0 ? Math.min(100, Math.round((funded / target) * 100)) : 0;
  return {
    id: g.id,
    branchId: g.branchId,
    goalTypeId: g.goalTypeId ?? null,
    name: g.name,
    targetAmount: target,
    funded: round2(funded),
    remaining: round2(remaining),
    percentage,
    isMonthly: !!g.isMonthly,
    dayOfMonth: g.dayOfMonth ?? null,
    deadline: g.deadline ? fmtDateStr(g.deadline) : null,
    cycleNo: g.cycleNo,
    cycleStart: fmtDateStr(g.cycleStart),
    cycleEnd: fmtDateStr(g.cycleEnd),
    status: g.status,
    deadlineDoneAt: g.deadlineDoneAt ? fmtDateStr(g.deadlineDoneAt) : null,
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
    lastPayment,
    ...classifyGoal(g, history),
  };
}

function fmtDateStr(v: Date | string): string {
  return fmtDate(v instanceof Date ? v : new Date(v));
}

function serializePayment(p: any) {
  return {
    id: p.id,
    goalId: p.goalId,
    cycleNo: p.cycleNo,
    amount: p.amount.toNumber(),
    note: p.note,
    userId: p.userId ?? null,
    paidAt: p.paidAt,
    isLate: !!p.isLate,
    lateDays: p.lateDays ?? 0,
  };
}

function serializeHistory(h: any) {
  return {
    id: h.id,
    goalId: h.goalId,
    cycleNo: h.cycleNo,
    goalName: h.goalName,
    startedAt: fmtDateStr(h.startedAt),
    completedAt: fmtDateStr(h.completedAt),
    amount: h.amount.toNumber(),
    wasLate: !!h.wasLate,
    lateDays: h.lateDays ?? 0,
  };
}

async function lastPaymentOf(goalId: number): Promise<LastPaymentInfo | null> {
  const p = await prisma.goalPayment.findFirst({
    where: { goalId },
    orderBy: { id: 'desc' },
  });
  if (!p) return null;
  return {
    id: p.id,
    amount: p.amount.toNumber(),
    paidAt: p.paidAt,
    isLate: !!p.isLate,
    lateDays: p.lateDays ?? 0,
    note: p.note,
  };
}

async function fundedOf(goalId: number, cycleNo: number, client: any = prisma): Promise<number> {
  const agg = await client.goalPayment.aggregate({
    where: { goalId, cycleNo },
    _sum: { amount: true },
  });
  return agg._sum.amount ? agg._sum.amount.toNumber() : 0;
}

async function latestHistoryOf(goalId: number, client: any = prisma): Promise<ReturnType<typeof serializeHistory> | null> {
  const h: any = await client.goalHistory.findFirst({
    where: { goalId },
    orderBy: { completedAt: 'desc' },
  });
  return h ? serializeHistory(h) : null;
}

// ─────────────────────────── قراءة الهدف مع تمويله ───────────────────────────

async function listGoals(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const goals = await prisma.goal.findMany({
    where: { branchId, status: { in: ['ACTIVE', 'COMPLETED'] } },
  });
  const out = await Promise.all(
    goals.map(async (g: any) => {
      const [funded, lastPayment, history] = await Promise.all([
        fundedOf(g.id, g.cycleNo),
        lastPaymentOf(g.id),
        latestHistoryOf(g.id),
      ]);
      return serializeGoal(g, funded, lastPayment, history);
    }),
  );
  out.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
    if (a.status === 'COMPLETED') return String(b.deadlineDoneAt ?? '').localeCompare(String(a.deadlineDoneAt ?? ''));
    return a.cycleEnd.localeCompare(b.cycleEnd);
  });
  res.json({ items: out });
}

// ─────────────────────────── تاريخ الإنجازات ───────────────────────────

async function getHistory(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;

  const where: Prisma.GoalHistoryWhereInput = { branchId };
  const [total, items] = await Promise.all([
    prisma.goalHistory.count({ where }),
    prisma.goalHistory.findMany({
      where,
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
    }),
  ]);

  res.json({
    items: items.map(serializeHistory),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

// ─────────────────────────── إنشاء هدف ───────────────────────────

async function createGoal(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { goalTypeId, targetAmount, isMonthly, dayOfMonth, deadline } = req.body;

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const goalType = await prisma.goalType.findUnique({ where: { id: Number(goalTypeId) } });
  if (!goalType) throw new AppError(400, 'صنف الهدف غير موجود');
  const name = goalType.name;

  let monthDay: number | null = null;
  let deadlineDate: string | null = null;
  let cycleStart = fmtDate(new Date());
  let cycleEnd: string;

  if (isMonthly) {
    monthDay = Number(dayOfMonth);
    cycleEnd = fmtDate(nextDue(new Date(), monthDay));
  } else {
    deadlineDate = String(deadline);
    const dl = parseDate(deadlineDate);
    if (fmtDate(dl) < cycleStart) {
      throw new AppError(400, 'تاريخ انتهاء الهدف يجب أن يكون اليوم أو بعده');
    }
    cycleEnd = deadlineDate;
  }

  const goal = await prisma.goal.create({
    data: {
      branchId,
      goalTypeId: goalType.id,
      name,
      targetAmount: new Prisma.Decimal(round2(targetAmount)),
      isMonthly: isMonthly ? 1 : 0,
      dayOfMonth: monthDay,
      deadline: deadlineDate,
      cycleNo: 1,
      cycleStart,
      cycleEnd,
      status: 'ACTIVE',
      deadlineDoneAt: null,
    },
  });

  const serialized = serializeGoal(goal, 0, null);
  emitToBranch(branchId, 'goal:created', { goal: serialized });
  emitToAdmins('goal:created', { goal: serialized });

  res.status(201).json({ goal: serialized });
}

// ─────────────────────────── تعديل هدف ───────────────────────────

async function updateGoal(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const goalId = Number(req.params.goalId);
  const { goalTypeId, targetAmount, isMonthly, dayOfMonth, deadline } = req.body;

  const goal: any = await prisma.goal.findUnique({ where: { id: goalId } });
  if (!goal || goal.branchId !== branchId) throw new AppError(404, 'الهدف غير موجود');
  if (goal.status !== 'ACTIVE') throw new AppError(400, 'لا يمكن تعديل هدف مُنجز');

  const data: Record<string, unknown> = {};
  if (goalTypeId !== undefined) {
    const goalType = await prisma.goalType.findUnique({ where: { id: Number(goalTypeId) } });
    if (!goalType) throw new AppError(400, 'صنف الهدف غير موجود');
    data.goalTypeId = goalType.id;
    data.name = goalType.name;
  }
  if (targetAmount !== undefined) data.targetAmount = new Prisma.Decimal(round2(targetAmount));

  if (isMonthly !== undefined || dayOfMonth !== undefined || deadline !== undefined) {
    const nowMonthly = isMonthly !== undefined ? !!isMonthly : !!goal.isMonthly;
    if (nowMonthly) {
      const day = Number(dayOfMonth ?? goal.dayOfMonth);
      data.isMonthly = 1;
      data.dayOfMonth = day;
      data.deadline = null;
      data.cycleEnd = fmtDate(nextDue(new Date(goal.cycleStart), day));
    } else {
      const dl = deadline ?? goal.deadline;
      if (!dl) throw new AppError(400, 'حدد تاريخ انتهاء الهدف');
      if (fmtDate(parseDate(fmtDateStr(dl))) < fmtDate(new Date(goal.cycleStart))) {
        throw new AppError(400, 'تاريخ انتهاء الهدف لا يمكن أن يسبق بداية الدورة');
      }
      const dlStr = fmtDateStr(dl);
      data.isMonthly = 0;
      data.dayOfMonth = null;
      data.deadline = dlStr;
      data.cycleEnd = dlStr;
    }
  }

  const updated = await prisma.goal.update({ where: { id: goalId }, data });
  const [funded, lastPayment, history] = await Promise.all([fundedOf(updated.id, updated.cycleNo), lastPaymentOf(updated.id), latestHistoryOf(updated.id)]);
  const serialized = serializeGoal(updated, funded, lastPayment, history);

  emitToBranch(branchId, 'goal:updated', { goal: serialized });
  emitToAdmins('goal:updated', { goal: serialized });

  res.json({ goal: serialized });
}

// ─────────────────────────── أرشفة هدف ───────────────────────────

async function archiveGoal(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const goalId = Number(req.params.goalId);

  const goal: any = await prisma.goal.findUnique({ where: { id: goalId } });
  if (!goal || goal.branchId !== branchId) throw new AppError(404, 'الهدف غير موجود');

  const updated = await prisma.goal.update({
    where: { id: goalId },
    data: { status: 'ARCHIVED' },
  });

  emitToBranch(branchId, 'goal:deleted', { id: goalId });
  emitToAdmins('goal:deleted', { id: goalId, goal: serializeGoal(updated, 0, null) });

  res.json({ message: 'تم حذف الهدف وأرشفته مع سجل دفعاته' });
}

// ─────────────────────────── إنجاز الدورة إذا اكتمل التمويل ───────────────────────────
// مشاركة بين إضافة دفعة وتعديلها: تسجيل في التاريخ ثم تقديم الدورة/إغلاق الهدف.

async function completeCycleIfReached(tx: any, goal: any, paidAt: Date, today: string) {
  const funded = await fundedOf(goal.id, goal.cycleNo, tx);
  const target = goal.targetAmount.toNumber();
  if (funded < target) return { goal, completed: false, funded };

  const wasLate = paidAt.getTime() > new Date(goal.cycleEnd).getTime();
  const lateDays = wasLate ? overdueDays(paidAt, new Date(goal.cycleEnd)) : 0;

  await tx.goalHistory.create({
    data: {
      goalId: goal.id,
      branchId: goal.branchId,
      cycleNo: goal.cycleNo,
      goalName: goal.name,
      startedAt: new Date(goal.cycleStart),
      completedAt: new Date(today),
      amount: new Prisma.Decimal(target),
      wasLate: wasLate ? 1 : 0,
      lateDays,
    },
  });

  let updatedGoal = goal;
  if (goal.isMonthly) {
    const next = advanceMonthlyCycle({
      cycleNo: goal.cycleNo,
      cycleStart: fmtDateStr(goal.cycleStart),
      cycleEnd: fmtDateStr(goal.cycleEnd),
      dayOfMonth: goal.dayOfMonth,
    });
    updatedGoal = await tx.goal.update({
      where: { id: goal.id },
      data: {
        cycleNo: next.cycleNo,
        cycleStart: next.cycleStart,
        cycleEnd: next.cycleEnd,
        updatedAt: new Date(),
      },
    });
  } else {
    updatedGoal = await tx.goal.update({
      where: { id: goal.id },
      data: { status: 'COMPLETED', deadlineDoneAt: today, updatedAt: new Date() },
    });
  }

  return { goal: updatedGoal, completed: true, funded };
}

// ─────────────────────────── إضافة دفعة وتتبع الإنجاز ───────────────────────────

async function addPayment(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const goalId = Number(req.params.goalId);
  const { amount, note } = req.body;
  const paidAt = new Date();
  const today = fmtDate(paidAt);

  const result = await prisma.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT id FROM branch_goals WHERE id = ${goalId} FOR UPDATE`;

    const goal: any = await tx.goal.findUnique({ where: { id: goalId } });
    if (!goal || goal.branchId !== branchId) throw new AppError(404, 'الهدف غير موجود');
    if (goal.status !== 'ACTIVE') throw new AppError(400, 'لا يمكن إضافة دفعة لهدف مُنجز');

    const late = paymentLateInfo(paidAt, new Date(goal.cycleEnd));

    const payment = await tx.goalPayment.create({
      data: {
        goalId,
        branchId,
        cycleNo: goal.cycleNo,
        amount: new Prisma.Decimal(round2(amount)),
        note: note ?? null,
        userId: req.user?.id ?? null,
        paidAt,
        isLate: late.isLate ? 1 : 0,
        lateDays: late.lateDays,
      },
    });

    const expense = await tx.expense.create({
      data: {
        branchId,
        userId: req.user?.id ?? null,
        type: ExpenseType.GOAL,
        amount: new Prisma.Decimal(round2(amount)),
        note: goalLogicNote(goal.name, goal.cycleNo),
        goalPaymentId: payment.id,
        goalName: goal.name,
      },
      include: { user: { select: { id: true, name: true } } },
    });

    const { goal: updatedGoal, completed } = await completeCycleIfReached(tx, goal, paidAt, today);

    return { goal: updatedGoal, payment, expense, completed };
  });

  const serializedGoal = serializeGoal(result.goal, await fundedOf(goalId, result.goal.cycleNo), await lastPaymentOf(goalId), await latestHistoryOf(goalId));

  emitToBranch(branchId, 'expense:created', { expense: serializeExpense(result.expense) });
  emitToAdmins('expense:created', { expense: serializeExpense(result.expense) });
  emitToBranch(branchId, 'goal-payment:created', { payment: serializePayment(result.payment), goalId });
  emitToAdmins('goal-payment:created', { payment: serializePayment(result.payment), goal: serializedGoal });
  if (result.completed) {
    emitToBranch(branchId, 'goal:completed', { goal: serializedGoal });
    emitToAdmins('goal:completed', { goal: serializedGoal });
  } else {
    emitToBranch(branchId, 'goal:updated', { goal: serializedGoal });
    emitToAdmins('goal:updated', { goal: serializedGoal });
  }

  res.status(201).json({ payment: serializePayment(result.payment), goal: serializedGoal, completed: result.completed });
}

// ─────────────────────────── تعديل دفعة (يخصم/يزيد مصروف الهدف) ───────────────────────────

async function updatePayment(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const goalId = Number(req.params.goalId);
  const paymentId = Number(req.params.paymentId);
  const { amount, note } = req.body;

  const result = await prisma.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT id FROM branch_goals WHERE id = ${goalId} FOR UPDATE`;

    const goal: any = await tx.goal.findUnique({ where: { id: goalId } });
    if (!goal || goal.branchId !== branchId) throw new AppError(404, 'الهدف غير موجود');

    const payment: any = await tx.goalPayment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.goalId !== goalId) throw new AppError(404, 'الدفعة غير موجودة');

    if (goal.status !== 'ACTIVE') throw new AppError(400, 'لا يمكن تعديل دفعة من هدف مُنجز');
    if (payment.cycleNo < goal.cycleNo) throw new AppError(400, 'لا يمكن تعديل دفعة من دورة اكتملت');

    const paid2 = round2(amount !== undefined ? amount : payment.amount.toNumber());
    const updatedPayment = await tx.goalPayment.update({
      where: { id: paymentId },
      data: {
        amount: new Prisma.Decimal(paid2),
        ...(note !== undefined ? { note: note ?? null } : {}),
      },
    });

    const expense: any = await tx.expense.findFirst({ where: { goalPaymentId: paymentId } });
    const updatedExpense = expense
      ? await tx.expense.update({
          where: { id: expense.id },
          data: { amount: new Prisma.Decimal(paid2) },
          include: { user: { select: { id: true, name: true } } },
        })
      : null;

    const today = fmtDate(new Date());
    const { goal: updatedGoal, completed } = await completeCycleIfReached(tx, goal, updatedPayment.paidAt, today);

    return { goal: updatedGoal, payment: updatedPayment, expense: updatedExpense, completed };
  });

  const serializedGoal = serializeGoal(result.goal, await fundedOf(goalId, result.goal.cycleNo), await lastPaymentOf(goalId), await latestHistoryOf(goalId));

  emitToBranch(branchId, 'goal-payment:updated', { payment: serializePayment(result.payment), goalId });
  emitToAdmins('goal-payment:updated', { payment: serializePayment(result.payment), goal: serializedGoal });
  if (result.expense) {
    emitToBranch(branchId, 'expense:updated', { expense: serializeExpense(result.expense) });
    emitToAdmins('expense:updated', { expense: serializeExpense(result.expense) });
  }
  if (result.completed) {
    emitToBranch(branchId, 'goal:completed', { goal: serializedGoal });
    emitToAdmins('goal:completed', { goal: serializedGoal });
  } else {
    emitToBranch(branchId, 'goal:updated', { goal: serializedGoal });
    emitToAdmins('goal:updated', { goal: serializedGoal });
  }

  res.json({ payment: serializePayment(result.payment), goal: serializedGoal, completed: result.completed });
}

// ─────────────────────────── سجل دفعات هدف ───────────────────────────

async function listGoalPayments(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const goalId = Number(req.params.goalId);

  const goal: any = await prisma.goal.findUnique({ where: { id: goalId } });
  if (!goal || goal.branchId !== branchId) throw new AppError(404, 'الهدف غير موجود');

  const payments = await prisma.goalPayment.findMany({
    where: { goalId },
    orderBy: [{ cycleNo: 'desc' }, { id: 'desc' }],
  });

  res.json({ items: payments.map(serializePayment) });
}

// ─────────────────────────── حذف دفعة (يحذف مصروف الهدف المرتبط) ───────────────────────────

async function deletePayment(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const goalId = Number(req.params.goalId);
  const paymentId = Number(req.params.paymentId);

  const result = await prisma.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT id FROM branch_goals WHERE id = ${goalId} FOR UPDATE`;

    const goal: any = await tx.goal.findUnique({ where: { id: goalId } });
    if (!goal || goal.branchId !== branchId) throw new AppError(404, 'الهدف غير موجود');

    const payment: any = await tx.goalPayment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.goalId !== goalId) throw new AppError(404, 'الدفعة غير موجودة');

    if (goal.status !== 'ACTIVE') throw new AppError(400, 'لا يمكن حذف دفعة من هدف مُنجز');
    if (payment.cycleNo < goal.cycleNo) throw new AppError(400, 'لا يمكن حذف دفعة من دورة اكتملت');

    const expense: any = await tx.expense.findFirst({ where: { goalPaymentId: paymentId } });
    if (expense) await tx.expense.delete({ where: { id: expense.id } });
    await tx.goalPayment.delete({ where: { id: paymentId } });

    return { expense, fundedAfter: await fundedOf(goalId, goal.cycleNo, tx) };
  });

  const serializedGoal = serializeGoal(await prisma.goal.findUnique({ where: { id: goalId } }), result.fundedAfter, await lastPaymentOf(goalId), await latestHistoryOf(goalId));

  if (result.expense) {
    emitToBranch(branchId, 'expense:deleted', { id: result.expense.id });
    emitToAdmins('expense:deleted', { id: result.expense.id });
  }
  emitToBranch(branchId, 'goal-payment:deleted', { id: paymentId, goalId });
  emitToAdmins('goal-payment:deleted', { id: paymentId, goal: serializedGoal });
  emitToBranch(branchId, 'goal:updated', { goal: serializedGoal });
  emitToAdmins('goal:updated', { goal: serializedGoal });

  res.json({ message: 'تم حذف الدفعة ومرتبطها من المصروفات' });
}

export { addPayment, archiveGoal, createGoal, deletePayment, getHistory, listGoalPayments, listGoals, updateGoal, updatePayment };