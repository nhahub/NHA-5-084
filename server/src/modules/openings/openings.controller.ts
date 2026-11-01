import type { Request, Response } from 'express';
import { getMonthlyOpeningReport } from '../../lib/monthlyOpening.js';
import type { MonthlyOpeningQueryInput } from './openings.schema.js';

/**
 * تقرير الوزن الافتتاحي الشهري:
 * إجمالي وزن الفضة (رجالي + حريمي + كسر + سبائك) في أول الشهر، والرصيد الحالي حتى التاريخ المطلوب،
 * وسجل كل حركة أثّرت على هذا الإجمالي (زيادة/نقصان) بتاريخها وفرعها.
 */
export async function getMonthlyOpening(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as MonthlyOpeningQueryInput;
  res.json(await getMonthlyOpeningReport(query));
}
