import { z } from "zod";
import { handler, ok, created, fail, searchParams, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

const membershipCreateSchema = z.object({
  entityId: z.string().min(1),
  email: z.string().email("E-mail inválido"),
  role: z.enum(["ADMIN", "EDITOR", "VIEWER"]),
});

// GET /api/memberships?entityId=...  → membros da entidade (memberships + dados do owner)
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const entity = await prisma.entity.findUnique({
    where: { id: entityId },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      memberships: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!entity) throw new ApiError("Entidade não encontrada", 404);

  return ok({
    owner: entity.owner,
    memberships: entity.memberships,
  });
});

// POST /api/memberships  {entityId, email, role}
// Apenas OWNER/ADMIN podem adicionar membros.
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const data = membershipCreateSchema.parse(raw);

  const { user, role } = await requireEntityAccess(data.entityId, { write: true });
  if (role !== "OWNER" && role !== "ADMIN") {
    return fail("Apenas proprietário ou administrador podem gerenciar membros", 403);
  }

  const entity = await prisma.entity.findUnique({ where: { id: data.entityId } });
  if (!entity) throw new ApiError("Entidade não encontrada", 404);

  const target = await prisma.user.findUnique({
    where: { email: data.email.toLowerCase() },
    select: { id: true, name: true, email: true },
  });
  if (!target) {
    return fail("Nenhum usuário encontrado com este e-mail. Peça que ele crie uma conta primeiro.", 404);
  }

  if (target.id === entity.ownerId) {
    return fail("Este usuário já é o proprietário da entidade", 409);
  }

  const existing = await prisma.entityMembership.findUnique({
    where: { userId_entityId: { userId: target.id, entityId: data.entityId } },
  });
  if (existing) {
    return fail("Este usuário já é membro da entidade", 409);
  }

  const membership = await prisma.entityMembership.create({
    data: { userId: target.id, entityId: data.entityId, role: data.role },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  await writeAudit({
    userId: user.id,
    entityId: data.entityId,
    action: "CREATE",
    targetType: "EntityMembership",
    targetId: membership.id,
    summary: `${target.email} adicionado como ${data.role}`,
    after: membership,
  });

  return created(membership);
});
