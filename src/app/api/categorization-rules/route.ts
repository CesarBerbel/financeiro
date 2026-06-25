import { z } from "zod";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { categorizationRuleSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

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

// GET /api/categorization-rules?entityId=...  → lista de regras automáticas
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const rules = await prisma.categorizationRule.findMany({
    where: { entityId },
    include: { setCategory: true },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
  });
  return ok(rules);
});

// POST /api/categorization-rules  → cria regra (entityId no corpo)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = categorizationRuleSchema.parse(raw);

  const refError = await assertReferences(entityId, data);
  if (refError) return fail(refError, 422);

  const rule = await prisma.categorizationRule.create({
    data: {
      entityId,
      name: data.name,
      matchField: data.matchField,
      operator: data.operator,
      value: data.value,
      setCategoryId: data.setCategoryId ?? null,
      setCostCenterId: data.setCostCenterId ?? null,
      setProjectId: data.setProjectId ?? null,
      setTags: data.setTags ?? null,
      priority: data.priority,
      active: data.active,
    },
  });

  await writeAudit({
    userId: user.id, entityId, action: "CREATE",
    targetType: "CategorizationRule", targetId: rule.id,
    summary: `Regra ${rule.name} criada`, after: rule,
  });
  return created(rule);
});
