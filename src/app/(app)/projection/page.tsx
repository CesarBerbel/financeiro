import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { ensureGeneratedForEntity } from "@/lib/recurrence";
import { buildProjection } from "@/lib/projection";
import { addMonthsUtc, startOfUtcDay } from "@/lib/utils";
import { serialize } from "@/lib/serialize";
import { PageHeader } from "@/components/ui";
import { ProjectionView } from "@/components/projection/projection-view";

export const dynamic = "force-dynamic";

export default async function ProjectionPage() {
  const { entity } = await getActiveContext();

  // Materializa previstos até 12 meses à frente antes de projetar.
  const horizon = addMonthsUtc(startOfUtcDay(new Date()), 12);
  await ensureGeneratedForEntity(entity.id, horizon);

  const [accounts, projection] = await Promise.all([
    prisma.account.findMany({
      where: { entityId: entity.id, status: { not: "ARCHIVED" } },
      orderBy: [{ name: "asc" }],
      select: { id: true, name: true, currency: true, type: true },
    }),
    buildProjection({ entityId: entity.id, granularity: "monthly" }),
  ]);

  return (
    <>
      <PageHeader
        title="Projeção de saldo"
        description="Saldo futuro consolidando confirmados, previstos e atrasados, com simulação de cenários."
      />

      <ProjectionView
        entityId={entity.id}
        baseCurrency={entity.baseCurrency}
        accounts={serialize(accounts)}
        initial={serialize(projection)}
      />
    </>
  );
}
