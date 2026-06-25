import { handler, ok, fail, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { generateRuleOccurrences } from "@/lib/recurrence";
import { addMonthsUtc, startOfUtcDay } from "@/lib/utils";

async function loadRule(id: string) {
  const rule = await prisma.recurringRule.findUnique({ where: { id } });
  if (!rule) throw new ApiError("Recorrência não encontrada", 404);
  return rule;
}

// POST /api/recurrences/:id/pause → alterna ACTIVE <-> PAUSED
export const POST = handler(async (_req, { params }) => {
  const before = await loadRule(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });

  if (before.status === "ENDED") {
    return fail("Recorrência encerrada não pode ser pausada ou reativada", 400);
  }

  const today = startOfUtcDay(new Date());
  const target = before.status === "ACTIVE" ? "PAUSED" : "ACTIVE";

  // Ao pausar, remove os lançamentos previstos futuros não confirmados.
  let removed = 0;
  if (target === "PAUSED") {
    const res = await prisma.transaction.deleteMany({
      where: {
        recurringRuleId: before.id,
        status: "PLANNED",
        competenceDate: { gte: today },
      },
    });
    removed = res.count;
  }

  const updated = await prisma.recurringRule.update({
    where: { id: params.id },
    data: { status: target },
  });

  // Ao reativar, regenera os lançamentos previstos para os próximos 12 meses.
  let generated = 0;
  if (target === "ACTIVE") {
    const entity = await prisma.entity.findUnique({
      where: { id: updated.entityId },
    });
    if (entity) {
      const horizon = addMonthsUtc(today, 12);
      generated = await generateRuleOccurrences(
        updated,
        horizon,
        entity.baseCurrency,
      );
    }
  }

  await writeAudit({
    userId: user.id,
    entityId: updated.entityId,
    action: "UPDATE",
    targetType: "RecurringRule",
    targetId: updated.id,
    summary:
      target === "PAUSED"
        ? `Recorrência ${updated.description} pausada (${removed} previsto(s) removido(s))`
        : `Recorrência ${updated.description} reativada (${generated} previsto(s) gerado(s))`,
    before,
    after: updated,
  });

  return ok({ rule: updated, removed, generated });
});
