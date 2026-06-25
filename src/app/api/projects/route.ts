import { z } from "zod";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { projectSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

// GET /api/projects?entityId=...  → lista de projetos da entidade
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const projects = await prisma.project.findMany({
    where: { entityId },
    orderBy: [{ status: "asc" }, { name: "asc" }],
  });
  return ok(projects);
});

// POST /api/projects  → cria projeto (entityId no corpo)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = projectSchema.parse(raw);

  const project = await prisma.project.create({
    data: { entityId, name: data.name, code: data.code ?? null, status: data.status },
  });

  await writeAudit({
    userId: user.id, entityId, action: "CREATE",
    targetType: "Project", targetId: project.id,
    summary: `Projeto ${project.name} criado`, after: project,
  });
  return created(project);
});
