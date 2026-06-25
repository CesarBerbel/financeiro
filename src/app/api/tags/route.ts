import { z } from "zod";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { tagSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

// GET /api/tags?entityId=...  → lista de tags da entidade
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const tags = await prisma.tag.findMany({
    where: { entityId },
    orderBy: [{ name: "asc" }],
  });
  return ok(tags);
});

// POST /api/tags  → cria tag (entityId no corpo)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = tagSchema.parse(raw);

  // nome único por entidade (constraint @@unique([entityId, name]))
  const dup = await prisma.tag.findUnique({
    where: { entityId_name: { entityId, name: data.name } },
  });
  if (dup) return fail("Já existe uma tag com esse nome", 422);

  const tag = await prisma.tag.create({
    data: { entityId, name: data.name, color: data.color },
  });

  await writeAudit({
    userId: user.id, entityId, action: "CREATE",
    targetType: "Tag", targetId: tag.id, summary: `Tag ${tag.name} criada`, after: tag,
  });
  return created(tag);
});
