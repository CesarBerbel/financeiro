import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { PageHeader } from "@/components/ui";
import { ImportWizard } from "@/components/import/import-wizard";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const { entity, role } = await getActiveContext();

  const accounts = await prisma.account.findMany({
    where: { entityId: entity.id, status: { not: "ARCHIVED" } },
    orderBy: [{ name: "asc" }],
    select: { id: true, name: true, currency: true, type: true },
  });

  return (
    <>
      <PageHeader
        title="Importação CSV"
        description="Importe extratos bancários e de cartão em CSV, mapeie as colunas e concilie evitando duplicidades."
      />

      <ImportWizard
        entityId={entity.id}
        baseCurrency={entity.baseCurrency}
        accounts={serialize(accounts)}
        canWrite={role !== "VIEWER"}
      />
    </>
  );
}
