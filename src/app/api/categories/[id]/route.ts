import { handler, ok, fail, parseBody, ApiError } from "@/lib/api";
import { categorySchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

async function loadCategory(id: string) {
  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) throw new ApiError("Categoria não encontrada", 404);
  return category;
}

export const GET = handler(async (_req, { params }) => {
  const category = await loadCategory(params.id);
  await requireEntityAccess(category.entityId);
  return ok(category);
});

export const PATCH = handler(async (req, { params }) => {
  const before = await loadCategory(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });
  const data = await parseBody(req, categorySchema.partial());

  // não permite que uma categoria seja pai de si mesma
  if (data.parentId !== undefined && data.parentId) {
    if (data.parentId === params.id) return fail("Uma categoria não pode ser pai dela mesma", 422);
    const parent = await prisma.category.findUnique({ where: { id: data.parentId } });
    if (!parent || parent.entityId !== before.entityId) {
      return fail("Categoria-pai inválida", 422);
    }
  }

  const category = await prisma.category.update({
    where: { id: params.id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.kind !== undefined && { kind: data.kind }),
      ...(data.parentId !== undefined && { parentId: data.parentId ?? null }),
      ...(data.color !== undefined && { color: data.color }),
      ...(data.icon !== undefined && { icon: data.icon ?? null }),
    },
  });

  await writeAudit({
    userId: user.id, entityId: category.entityId, action: "UPDATE",
    targetType: "Category", targetId: category.id, before, after: category,
  });
  return ok(category);
});

// DELETE: desvincula transações/recorrências/etc (set null) e remove subcategorias-órfãs (sobem para o pai), então exclui.
export const DELETE = handler(async (_req, { params }) => {
  const category = await loadCategory(params.id);
  const { user } = await requireEntityAccess(category.entityId, { write: true });

  await prisma.$transaction([
    // reapontar filhos para o pai da categoria removida (preserva hierarquia)
    prisma.category.updateMany({
      where: { parentId: category.id },
      data: { parentId: category.parentId ?? null },
    }),
    // desvincular usos
    prisma.transaction.updateMany({ where: { categoryId: category.id }, data: { categoryId: null } }),
    prisma.recurringRule.updateMany({ where: { categoryId: category.id }, data: { categoryId: null } }),
    prisma.installmentPlan.updateMany({ where: { categoryId: category.id }, data: { categoryId: null } }),
    prisma.budget.updateMany({ where: { categoryId: category.id }, data: { categoryId: null } }),
    prisma.categorizationRule.updateMany({ where: { setCategoryId: category.id }, data: { setCategoryId: null } }),
    prisma.category.delete({ where: { id: category.id } }),
  ]);

  await writeAudit({
    userId: user.id, entityId: category.entityId, action: "DELETE",
    targetType: "Category", targetId: category.id,
    summary: `Categoria ${category.name} excluída (vínculos desfeitos)`, before: category,
  });
  return ok({ deleted: true });
});
