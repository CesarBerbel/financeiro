import { handler, ok, fail, searchParams } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { parseDateInput, addDaysUtc } from "@/lib/utils";
import type { Prisma } from "@prisma/client";

// GET /api/audit?entityId=...&action=...&targetType=...&from=...&to=...&limit=...
//   → histórico de auditoria da entidade (read-only), mais recente primeiro.
export const GET = handler(async (req) => {
  const params = searchParams(req);
  const entityId = params.get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const action = params.get("action");
  const targetType = params.get("targetType");
  const from = params.get("from");
  const to = params.get("to");

  const rawLimit = Number(params.get("limit"));
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 100;

  const where: Prisma.AuditLogWhereInput = { entityId };
  if (action) where.action = action;
  if (targetType) where.targetType = targetType;

  if (from || to) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (from) createdAt.gte = parseDateInput(from);
    // "to" inclui o dia inteiro: usa o início do dia seguinte como limite exclusivo.
    if (to) createdAt.lt = addDaysUtc(parseDateInput(to), 1);
    where.createdAt = createdAt;
  }

  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  });

  return ok(logs);
});
