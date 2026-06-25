import { z } from "zod";
import { handler, ok, fail, ApiError } from "@/lib/api";
import { recurringRuleSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { generateRuleOccurrences } from "@/lib/recurrence";
import { addMonthsUtc, startOfUtcDay } from "@/lib/utils";

const ruleInclude = {
  category: true,
  sourceAccount: true,
  destAccount: true,
  contact: true,
} as const;

async function loadRule(id: string) {
  const rule = await prisma.recurringRule.findUnique({ where: { id } });
  if (!rule) throw new ApiError("Recorrência não encontrada", 404);
  return rule;
}

/**
 * Remove os lançamentos PLANNED futuros (competenceDate >= hoje, não confirmados)
 * de uma regra, para permitir regeneração limpa.
 */
async function deleteFuturePlanned(ruleId: string): Promise<number> {
  const today = startOfUtcDay(new Date());
  const res = await prisma.transaction.deleteMany({
    where: {
      recurringRuleId: ruleId,
      status: "PLANNED",
      competenceDate: { gte: today },
    },
  });
  return res.count;
}

export const GET = handler(async (_req, { params }) => {
  const rule = await prisma.recurringRule.findUnique({
    where: { id: params.id },
    include: ruleInclude,
  });
  if (!rule) return fail("Recorrência não encontrada", 404);
  await requireEntityAccess(rule.entityId);
  return ok(rule);
});

// PATCH: atualiza a regra; scope ∈ "one" | "future" | "all" (default "future").
export const PATCH = handler(async (req, { params }) => {
  const before = await loadRule(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });

  const raw = await req.json().catch(() => ({}));
  const scope = z
    .enum(["one", "future", "all"])
    .catch("future")
    .parse(raw.scope);
  const data = recurringRuleSchema.partial().parse(raw);

  const updated = await prisma.recurringRule.update({
    where: { id: params.id },
    data: {
      ...(data.description !== undefined && { description: data.description }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.amountType !== undefined && { amountType: data.amountType }),
      ...(data.amount !== undefined && { amount: data.amount }),
      ...(data.currency !== undefined && { currency: data.currency }),
      ...(data.sourceAccountId !== undefined && { sourceAccountId: data.sourceAccountId }),
      ...(data.destAccountId !== undefined && { destAccountId: data.destAccountId }),
      ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
      ...(data.costCenterId !== undefined && { costCenterId: data.costCenterId }),
      ...(data.projectId !== undefined && { projectId: data.projectId }),
      ...(data.contactId !== undefined && { contactId: data.contactId }),
      ...(data.frequency !== undefined && { frequency: data.frequency }),
      ...(data.interval !== undefined && { interval: data.interval }),
      ...(data.startDate !== undefined && { startDate: data.startDate }),
      ...(data.endDate !== undefined && { endDate: data.endDate }),
      ...(data.dueDay !== undefined && { dueDay: data.dueDay }),
      ...(data.weekendRule !== undefined && { weekendRule: data.weekendRule }),
      ...(data.installmentsCount !== undefined && { installmentsCount: data.installmentsCount }),
      ...(data.reminderDaysBefore !== undefined && { reminderDaysBefore: data.reminderDaysBefore }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.notes !== undefined && { notes: data.notes }),
    },
  });

  await writeAudit({
    userId: user.id,
    entityId: updated.entityId,
    action: "UPDATE",
    targetType: "RecurringRule",
    targetId: updated.id,
    summary: `Recorrência ${updated.description} alterada (escopo: ${scope})`,
    before,
    after: updated,
  });

  // "one" não regenera os lançamentos futuros; "future"/"all" apagam PLANNED
  // futuros e regeneram a partir da regra atualizada.
  let regenerated = 0;
  if (scope !== "one") {
    const removed = await deleteFuturePlanned(updated.id);
    const entity = await prisma.entity.findUnique({
      where: { id: updated.entityId },
    });
    if (entity && updated.status === "ACTIVE") {
      const horizon = addMonthsUtc(startOfUtcDay(new Date()), 12);
      regenerated = await generateRuleOccurrences(
        updated,
        horizon,
        entity.baseCurrency,
      );
    }
    if (removed > 0 || regenerated > 0) {
      await writeAudit({
        userId: user.id,
        entityId: updated.entityId,
        action: "GENERATE",
        targetType: "RecurringRule",
        targetId: updated.id,
        summary: `${removed} previsto(s) removido(s), ${regenerated} regenerado(s) (${updated.description})`,
      });
    }
  }

  return ok({ rule: updated, regenerated });
});

// DELETE: encerra a regra (status ENDED), preservando o histórico realizado;
// apaga apenas os lançamentos PLANNED futuros ainda não confirmados.
export const DELETE = handler(async (_req, { params }) => {
  const before = await loadRule(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });

  const removed = await deleteFuturePlanned(before.id);

  const ended = await prisma.recurringRule.update({
    where: { id: params.id },
    data: { status: "ENDED" },
  });

  await writeAudit({
    userId: user.id,
    entityId: ended.entityId,
    action: "UPDATE",
    targetType: "RecurringRule",
    targetId: ended.id,
    summary: `Recorrência ${ended.description} encerrada (${removed} previsto(s) removido(s))`,
    before,
    after: ended,
  });

  return ok({ rule: ended, removed });
});
