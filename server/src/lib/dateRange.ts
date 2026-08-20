// Build a Prisma createdAt range filter from optional ISO datetime strings.
export function createdAtRange(
  from?: string,
  to?: string,
): { createdAt?: { gte?: Date; lte?: Date } } {
  const range: { gte?: Date; lte?: Date } = {};
  if (from) range.gte = new Date(from);
  if (to) range.lte = new Date(to);
  return Object.keys(range).length > 0 ? { createdAt: range } : {};
}

// Same as createdAtRange but scoped to completedAt (used to attribute
// reserved-sale profits to the day the reservation was completed).
export function completedAtRange(
  from?: string,
  to?: string,
): { completedAt?: { gte?: Date; lte?: Date } } {
  const range: { gte?: Date; lte?: Date } = {};
  if (from) range.gte = new Date(from);
  if (to) range.lte = new Date(to);
  return Object.keys(range).length > 0 ? { completedAt: range } : {};
}