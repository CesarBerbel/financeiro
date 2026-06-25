import { z } from "zod";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { categorySchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

// GET /api/categories?entityId=...  → lista de categorias da entidade (com pai/filhos)
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const categories = await prisma.category.findMany({
    where: { entityId },
    include: { parent: true, children: true },
    orderBy: [{ name: "asc" }],
  });
  return ok(categories);
});

// POST /api/categories  → cria categoria (entityId no corpo)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = categorySchema.parse(raw);

  // valida que o pai (se houver) pertence à mesma entidade
  if (data.parentId) {
    const parent = await prisma.category.findUnique({ where: { id: data.parentId } });
    if (!parent || parent.entityId !== entityId) {
      return fail("Categoria-pai inválida", 422);
    }
  }

  const category = await prisma.category.create({
    data: {
      entityId,
      name: data.name,
      kind: data.kind,
      parentId: data.parentId ?? null,
      color: data.color,
      icon: data.icon ?? null,
    },
  });

  await writeAudit({
    userId: user.id, entityId, action: "CREATE",
    targetType: "Category", targetId: category.id,
    summary: `Categoria ${category.name} criada`, after: category,
  });
  return created(category);
});
