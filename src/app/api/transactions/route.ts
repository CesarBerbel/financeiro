import { z } from "zod";
import { handler, ok, created, fail, searchParams, ApiError } from "@/lib/api";
import { transactionSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { buildTransactionData } from "@/lib/transactions";
import type { Prisma } from "@prisma/client";

const txInclude = {
  sourceAccount: true,
  destAccount: true,
  category: true,
  contact: true,
  tags: true,
} satisfies Prisma.TransactionInclude;

// GET /api/transactions?entityId=...&status=&type=&accountId=&categoryId=&contactId=&projectId=&from=&to=&q=
export const GET = handler(async (req) => {
  const sp = searchParams(req);
  const entityId = sp.get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const where: Prisma.TransactionWhereInput = { entityId };

  const status = sp.get("status");
  if (status) where.status = status;

  const type = sp.get("type");
  if (type) where.type = type;

  const accountId = sp.get("accountId");
  if (accountId) {
    where.OR = [{ sourceAccountId: accountId }, { destAccountId: accountId }];
  }

  const categoryId = sp.get("categoryId");
  if (categoryId) where.categoryId = categoryId;

  const contactId = sp.get("contactId");
  if (contactId) where.contactId = contactId;

  const projectId = sp.get("projectId");
  if (projectId) where.projectId = projectId;

  const from = sp.get("from");
  const to = sp.get("to");
  if (from || to) {
    const range: Prisma.DateTimeFilter = {};
    if (from) range.gte = new Date(`${from}T00:00:00.000Z`);
    if (to) range.lte = new Date(`${to}T23:59:59.999Z`);
    where.competenceDate = range;
  }

  const q = sp.get("q");
  if (q && q.trim()) where.description = { contains: q.trim() };

  const transactions = await prisma.transaction.findMany({
    where,
    include: txInclude,
    orderBy: [{ competenceDate: "desc" }, { createdAt: "desc" }],
    take: 500,
  });
  return ok(transactions);
});

// POST /api/transactions  → cria lançamento (entityId no corpo)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });

  const entity = await prisma.entity.findUnique({ where: { id: entityId } });
  if (!entity) throw new ApiError("Entidade não encontrada", 404);

  const input = transactionSchema.parse(raw);
  const data = await buildTransactionData(entity, input, user.id);

  const transaction = await prisma.transaction.create({
    data,
    include: txInclude,
  });

  await writeAudit({
    userId: user.id,
    entityId,
    action: "CREATE",
    targetType: "Transaction",
    targetId: transaction.id,
    summary: `Lançamento "${transaction.description}" criado`,
    after: transaction,
  });
  return created(transaction);
});
