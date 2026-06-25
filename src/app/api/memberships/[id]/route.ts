import { handler, ok, fail, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

// DELETE /api/memberships/:id  → remove um membro.
// Apenas OWNER/ADMIN podem remover.
export const DELETE = handler(async (_req, { params }) => {
  const membership = await prisma.entityMembership.findUnique({
    where: { id: params.id },
    include: { user: { select: { email: true } } },
  });
  if (!membership) throw new ApiError("Membro não encontrado", 404);

  const { user, role } = await requireEntityAccess(membership.entityId, { write: true });
  if (role !== "OWNER" && role !== "ADMIN") {
    return fail("Apenas proprietário ou administrador podem gerenciar membros", 403);
  }

  await prisma.entityMembership.delete({ where: { id: params.id } });

  await writeAudit({
    userId: user.id,
    entityId: membership.entityId,
    action: "DELETE",
    targetType: "EntityMembership",
    targetId: params.id,
    summary: `${membership.user.email} removido da entidade`,
    before: membership,
  });

  return ok({ ok: true });
});
