import { z } from "zod";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { recurringRuleSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { generateRuleOccurrences, nextOccurrence } from "@/lib/recurrence";
import { addMonthsUtc, startOfUtcDay } from "@/lib/utils";

const ruleInclude = {
  category: true,
  sourceAccount: true,
  destAccount: true,
  contact: true,
} as const;

// GET /api/recurrences?entityId=...  → lista de recorrências da entidade
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const rules = await prisma.recurringRule.findMany({
    where: { entityId },
    include: ruleInclude,
    orderBy: [{ status: "asc" }, { description: "asc" }],
  });

  const today = startOfUtcDay(new Date());
  const withNext = rules.map((rule) => ({
    ...rule,
    nextOccurrence:
      rule.status === "ENDED" ? null : nextOccurrence(rule, today),
  }));

  return ok(withNext);
});

// POST /api/recurrences  → cria recorrência e materializa lançamentos PLANNED
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = recurringRuleSchema.parse(raw);

  const entity = await prisma.entity.findUnique({ where: { id: entityId } });
  if (!entity) return fail("Entidade não encontrada", 404);

  const rule = await prisma.recurringRule.create({
    data: {
      entityId,
      description: data.description,
      type: data.type,
      amountType: data.amountType,
      amount: data.amount ?? null,
      currency: data.currency,
      sourceAccountId: data.sourceAccountId ?? null,
      destAccountId: data.destAccountId ?? null,
      categoryId: data.categoryId ?? null,
      costCenterId: data.costCenterId ?? null,
      projectId: data.projectId ?? null,
      contactId: data.contactId ?? null,
      frequency: data.frequency,
      interval: data.interval,
      startDate: data.startDate,
      endDate: data.endDate ?? null,
      dueDay: data.dueDay ?? null,
      weekendRule: data.weekendRule,
      installmentsCount: data.installmentsCount ?? null,
      reminderDaysBefore: data.reminderDaysBefore ?? null,
      status: data.status,
      notes: data.notes ?? null,
    },
  });

  await writeAudit({
    userId: user.id,
    entityId,
    action: "CREATE",
    targetType: "RecurringRule",
    targetId: rule.id,
    summary: `Recorrência ${rule.description} criada`,
    after: rule,
  });

  // Materializa lançamentos previstos para os próximos 12 meses.
  const horizon = addMonthsUtc(startOfUtcDay(new Date()), 12);
  const generated = await generateRuleOccurrences(
    rule,
    horizon,
    entity.baseCurrency,
  );

  if (generated > 0) {
    await writeAudit({
      userId: user.id,
      entityId,
      action: "GENERATE",
      targetType: "RecurringRule",
      targetId: rule.id,
      summary: `${generated} lançamento(s) previsto(s) gerado(s) para ${rule.description}`,
    });
  }

  return created({ rule, generated });
});
