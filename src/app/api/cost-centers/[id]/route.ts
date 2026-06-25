import { handler, ok, parseBody, ApiError } from "@/lib/api";
import { costCenterSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

async function loadCostCenter(id: string) {
  const costCenter = await prisma.costCenter.findUnique({ where: { id } });
  if (!costCenter) throw new ApiError("Centro de custo não encontrado", 404);
  return costCenter;
}

export const GET = handler(async (_req, { params }) => {
  const costCenter = await loadCostCenter(params.id);
  await requireEntityAccess(costCenter.entityId);
  return ok(costCenter);
});

export const PATCH = handler(async (req, { params }) => {
  const before = await loadCostCenter(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });
  const data = await parseBody(req, costCenterSchema.partial());

  const costCenter = await prisma.costCenter.update({
    where: { id: params.id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.code !== undefined && { code: data.code ?? null }),
    },
  });

  await writeAudit({
    userId: user.id, entityId: costCenter.entityId, action: "UPDATE",
    targetType: "CostCenter", targetId: costCenter.id, before, after: costCenter,
  });
  return ok(costCenter);
});

// DELETE: desvincula transações/recorrências (set null), então exclui.
export const DELETE = handler(async (_req, { params }) => {
  const costCenter = await loadCostCenter(params.id);
  const { user } = await requireEntityAccess(costCenter.entityId, { write: true });

  await prisma.$transaction([
    prisma.transaction.updateMany({ where: { costCenterId: costCenter.id }, data: { costCenterId: null } }),
    prisma.recurringRule.updateMany({ where: { costCenterId: costCenter.id }, data: { costCenterId: null } }),
    prisma.categorizationRule.updateMany({ where: { setCostCenterId: costCenter.id }, data: { setCostCenterId: null } }),
    prisma.costCenter.delete({ where: { id: costCenter.id } }),
  ]);

  await writeAudit({
    userId: user.id, entityId: costCenter.entityId, action: "DELETE",
    targetType: "CostCenter", targetId: costCenter.id,
    summary: `Centro de custo ${costCenter.name} excluído (vínculos desfeitos)`, before: costCenter,
  });
  return ok({ deleted: true });
});
