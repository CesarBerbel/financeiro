import { handler, ok, parseBody, ApiError } from "@/lib/api";
import { projectSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

async function loadProject(id: string) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) throw new ApiError("Projeto não encontrado", 404);
  return project;
}

export const GET = handler(async (_req, { params }) => {
  const project = await loadProject(params.id);
  await requireEntityAccess(project.entityId);
  return ok(project);
});

export const PATCH = handler(async (req, { params }) => {
  const before = await loadProject(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });
  const data = await parseBody(req, projectSchema.partial());

  const project = await prisma.project.update({
    where: { id: params.id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.code !== undefined && { code: data.code ?? null }),
      ...(data.status !== undefined && { status: data.status }),
    },
  });

  await writeAudit({
    userId: user.id, entityId: project.entityId, action: "UPDATE",
    targetType: "Project", targetId: project.id, before, after: project,
  });
  return ok(project);
});

// DELETE: desvincula transações/recorrências (set null), então exclui.
export const DELETE = handler(async (_req, { params }) => {
  const project = await loadProject(params.id);
  const { user } = await requireEntityAccess(project.entityId, { write: true });

  await prisma.$transaction([
    prisma.transaction.updateMany({ where: { projectId: project.id }, data: { projectId: null } }),
    prisma.recurringRule.updateMany({ where: { projectId: project.id }, data: { projectId: null } }),
    prisma.categorizationRule.updateMany({ where: { setProjectId: project.id }, data: { setProjectId: null } }),
    prisma.project.delete({ where: { id: project.id } }),
  ]);

  await writeAudit({
    userId: user.id, entityId: project.entityId, action: "DELETE",
    targetType: "Project", targetId: project.id,
    summary: `Projeto ${project.name} excluído (vínculos desfeitos)`, before: project,
  });
  return ok({ deleted: true });
});
