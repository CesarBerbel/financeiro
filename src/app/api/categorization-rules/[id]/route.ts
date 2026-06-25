import { handler, ok, fail, parseBody, ApiError } from "@/lib/api";
import { categorizationRuleSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

async function loadRule(id: string) {
  const rule = await prisma.categorizationRule.findUnique({ where: { id } });
  if (!rule) throw new ApiError("Regra não encontrada", 404);
  return rule;
}

/** Valida que as referências (categoria/centro/projeto) pertencem à entidade. */
async function assertReferences(
  entityId: string,
  data: { setCategoryId?: string | null; setCostCenterId?: string | null; setProjectId?: string | null },
): Promise<string | null> {
  if (data.setCategoryId) {
    const c = await prisma.category.findUnique({ where: { id: data.setCategoryId } });
    if (!c || c.entityId !== entityId) return "Categoria inválida";
  }
  if (data.setCostCenterId) {
    const cc = await prisma.costCenter.findUnique({ where: { id: data.setCostCenterId } });
    if (!cc || cc.entityId !== entityId) return "Centro de custo inválido";
  }
  if (data.setProjectId) {
    const p = await prisma.project.findUnique({ where: { id: data.setProjectId } });
    if (!p || p.entityId !== entityId) return "Projeto inválido";
  }
  return null;
}

export const GET = handler(async (_req, { params }) => {
  const rule = await loadRule(params.id);
  await requireEntityAccess(rule.entityId);
  return ok(rule);
});

export const PATCH = handler(async (req, { params }) => {
  const before = await loadRule(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });
  const data = await parseBody(req, categorizationRuleSchema.partial());

  const refError = await assertReferences(before.entityId, data);
  if (refError) return fail(refError, 422);

  const rule = await prisma.categorizationRule.update({
    where: { id: params.id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.matchField !== undefined && { matchField: data.matchField }),
      ...(data.operator !== undefined && { operator: data.operator }),
      ...(data.value !== undefined && { value: data.value }),
      ...(data.setCategoryId !== undefined && { setCategoryId: data.setCategoryId ?? null }),
      ...(data.setCostCenterId !== undefined && { setCostCenterId: data.setCostCenterId ?? null }),
      ...(data.setProjectId !== undefined && { setProjectId: data.setProjectId ?? null }),
      ...(data.setTags !== undefined && { setTags: data.setTags ?? null }),
      ...(data.priority !== undefined && { priority: data.priority }),
      ...(data.active !== undefined && { active: data.active }),
    },
  });

  await writeAudit({
    userId: user.id, entityId: rule.entityId, action: "UPDATE",
    targetType: "CategorizationRule", targetId: rule.id, before, after: rule,
  });
  return ok(rule);
});

export const DELETE = handler(async (_req, { params }) => {
  const rule = await loadRule(params.id);
  const { user } = await requireEntityAccess(rule.entityId, { write: true });

  await prisma.categorizationRule.delete({ where: { id: rule.id } });

  await writeAudit({
    userId: user.id, entityId: rule.entityId, action: "DELETE",
    targetType: "CategorizationRule", targetId: rule.id,
    summary: `Regra ${rule.name} excluída`, before: rule,
  });
  return ok({ deleted: true });
});
