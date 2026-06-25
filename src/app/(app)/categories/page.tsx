import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { PageHeader } from "@/components/ui";
import { ClassificationManager } from "@/components/categories/classification-manager";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const { entity, role } = await getActiveContext();

  const [categories, tags, costCenters, projects, rules] = await Promise.all([
    prisma.category.findMany({
      where: { entityId: entity.id },
      include: { parent: true, children: true },
      orderBy: [{ name: "asc" }],
    }),
    prisma.tag.findMany({
      where: { entityId: entity.id },
      orderBy: [{ name: "asc" }],
    }),
    prisma.costCenter.findMany({
      where: { entityId: entity.id },
      orderBy: [{ name: "asc" }],
    }),
    prisma.project.findMany({
      where: { entityId: entity.id },
      orderBy: [{ status: "asc" }, { name: "asc" }],
    }),
    prisma.categorizationRule.findMany({
      where: { entityId: entity.id },
      orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  return (
    <>
      <PageHeader
        title="Categorias & Classificação"
        description="Organize seus lançamentos com categorias, tags, centros de custo, projetos e regras automáticas."
      />

      <ClassificationManager
        entityId={entity.id}
        canWrite={role !== "VIEWER"}
        categories={serialize(categories)}
        tags={serialize(tags)}
        costCenters={serialize(costCenters)}
        projects={serialize(projects)}
        rules={serialize(rules)}
      />
    </>
  );
}
