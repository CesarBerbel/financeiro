import { handler, ok, created, parseBody, ApiError } from "@/lib/api";
import { entitySchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getAccessibleEntities } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

const DEFAULT_CATEGORIES = [
  { name: "Salário / Receita", kind: "INCOME", color: "#16a34a" },
  { name: "Moradia", kind: "EXPENSE", color: "#dc2626" },
  { name: "Alimentação", kind: "EXPENSE", color: "#ea580c" },
  { name: "Transporte", kind: "EXPENSE", color: "#0891b2" },
  { name: "Assinaturas", kind: "EXPENSE", color: "#7c3aed" },
  { name: "Impostos", kind: "EXPENSE", color: "#b91c1c" },
  { name: "Outros", kind: "BOTH", color: "#64748b" },
];

export const GET = handler(async () => {
  const user = await getCurrentUser();
  if (!user) throw new ApiError("Não autenticado", 401);
  return ok(await getAccessibleEntities(user.id));
});

export const POST = handler(async (req) => {
  const user = await getCurrentUser();
  if (!user) throw new ApiError("Não autenticado", 401);

  const data = await parseBody(req, entitySchema);
  const entity = await prisma.entity.create({
    data: {
      ownerId: user.id,
      name: data.name,
      type: data.type,
      taxIdType: data.taxIdType ?? null,
      taxId: data.taxId ?? null,
      baseCurrency: data.baseCurrency,
      country: data.country,
      color: data.color,
      notes: data.notes ?? null,
      categories: { create: DEFAULT_CATEGORIES },
    },
  });

  await writeAudit({
    userId: user.id, entityId: entity.id, action: "CREATE",
    targetType: "Entity", targetId: entity.id, summary: `Entidade ${entity.name} criada`, after: entity,
  });

  return created(entity);
});
