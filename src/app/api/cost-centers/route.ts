import { z } from "zod";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { costCenterSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

// GET /api/cost-centers?entityId=...  → lista de centros de custo da entidade
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const costCenters = await prisma.costCenter.findMany({
    where: { entityId },
    orderBy: [{ name: "asc" }],
  });
  return ok(costCenters);
});

// POST /api/cost-centers  → cria centro de custo (entityId no corpo)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = costCenterSchema.parse(raw);

  const costCenter = await prisma.costCenter.create({
    data: { entityId, name: data.name, code: data.code ?? null },
  });

  await writeAudit({
    userId: user.id, entityId, action: "CREATE",
    targetType: "CostCenter", targetId: costCenter.id,
    summary: `Centro de custo ${costCenter.name} criado`, after: costCenter,
  });
  return created(costCenter);
});
