import { handler, ok, fail, parseBody, ApiError } from "@/lib/api";
import { tagSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

async function loadTag(id: string) {
  const tag = await prisma.tag.findUnique({ where: { id } });
  if (!tag) throw new ApiError("Tag não encontrada", 404);
  return tag;
}

export const GET = handler(async (_req, { params }) => {
  const tag = await loadTag(params.id);
  await requireEntityAccess(tag.entityId);
  return ok(tag);
});

export const PATCH = handler(async (req, { params }) => {
  const before = await loadTag(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });
  const data = await parseBody(req, tagSchema.partial());

  if (data.name !== undefined && data.name !== before.name) {
    const dup = await prisma.tag.findUnique({
      where: { entityId_name: { entityId: before.entityId, name: data.name } },
    });
    if (dup) return fail("Já existe uma tag com esse nome", 422);
  }

  const tag = await prisma.tag.update({
    where: { id: params.id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.color !== undefined && { color: data.color }),
    },
  });

  await writeAudit({
    userId: user.id, entityId: tag.entityId, action: "UPDATE",
    targetType: "Tag", targetId: tag.id, before, after: tag,
  });
  return ok(tag);
});

// DELETE: tags têm relação implícita N:N com transações — basta deletar (Prisma desconecta).
export const DELETE = handler(async (_req, { params }) => {
  const tag = await loadTag(params.id);
  const { user } = await requireEntityAccess(tag.entityId, { write: true });

  await prisma.tag.delete({ where: { id: tag.id } });

  await writeAudit({
    userId: user.id, entityId: tag.entityId, action: "DELETE",
    targetType: "Tag", targetId: tag.id,
    summary: `Tag ${tag.name} excluída (desvinculada dos lançamentos)`, before: tag,
  });
  return ok({ deleted: true });
});
