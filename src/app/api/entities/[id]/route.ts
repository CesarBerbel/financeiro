import { handler, ok, parseBody, ApiError } from "@/lib/api";
import { entitySchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

export const PATCH = handler(async (req, { params }) => {
  const { user } = await requireEntityAccess(params.id, { write: true });
  const data = await parseBody(req, entitySchema.partial());
  const before = await prisma.entity.findUnique({ where: { id: params.id } });
  if (!before) throw new ApiError("Entidade não encontrada", 404);

  const entity = await prisma.entity.update({
    where: { id: params.id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.taxIdType !== undefined && { taxIdType: data.taxIdType }),
      ...(data.taxId !== undefined && { taxId: data.taxId }),
      ...(data.baseCurrency !== undefined && { baseCurrency: data.baseCurrency }),
      ...(data.country !== undefined && { country: data.country }),
      ...(data.color !== undefined && { color: data.color }),
      ...(data.notes !== undefined && { notes: data.notes }),
    },
  });

  await writeAudit({
    userId: user.id, entityId: entity.id, action: "UPDATE",
    targetType: "Entity", targetId: entity.id, before, after: entity,
  });
  return ok(entity);
});

export const DELETE = handler(async (_req, { params }) => {
  const { user, role } = await requireEntityAccess(params.id, { write: true });
  if (role !== "OWNER") throw new ApiError("Apenas o proprietário pode excluir a entidade", 403);

  const entity = await prisma.entity.findUnique({ where: { id: params.id } });
  if (!entity) throw new ApiError("Entidade não encontrada", 404);

  await prisma.entity.delete({ where: { id: params.id } });
  await writeAudit({
    userId: user.id, action: "DELETE", targetType: "Entity", targetId: params.id,
    summary: `Entidade ${entity.name} excluída`, before: entity,
  });
  return ok({ ok: true });
});
