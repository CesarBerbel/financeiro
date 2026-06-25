import { z } from "zod";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { accountSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

// GET /api/accounts?entityId=...  → lista de contas da entidade
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const accounts = await prisma.account.findMany({
    where: { entityId },
    orderBy: [{ status: "asc" }, { name: "asc" }],
  });
  return ok(accounts);
});

// POST /api/accounts  → cria conta (entityId no corpo)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = accountSchema.parse(raw);

  const account = await prisma.account.create({
    data: {
      entityId,
      name: data.name,
      type: data.type,
      institution: data.institution ?? null,
      currency: data.currency,
      initialBalance: data.initialBalance,
      ownership: data.ownership,
      country: data.country,
      status: data.status,
      creditLimit: data.creditLimit ?? null,
      closingDay: data.closingDay ?? null,
      dueDay: data.dueDay ?? null,
      notes: data.notes ?? null,
    },
  });

  await writeAudit({
    userId: user.id, entityId, action: "CREATE",
    targetType: "Account", targetId: account.id, summary: `Conta ${account.name} criada`, after: account,
  });
  return created(account);
});
