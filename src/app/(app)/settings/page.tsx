import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { toNumber } from "@/lib/money";
import { PageHeader } from "@/components/ui";
import { SettingsManager } from "@/components/settings/settings-manager";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { user, entity, role } = await getActiveContext();

  // Entidade ativa com owner e membros (com usuário).
  const fullEntity = await prisma.entity.findUnique({
    where: { id: entity.id },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      memberships: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  // Taxas de câmbio recentes (câmbio é global).
  const rates = await prisma.exchangeRate.findMany({
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 100,
  });

  const entityRow = serialize({
    id: entity.id,
    name: entity.name,
    type: entity.type,
    taxIdType: entity.taxIdType,
    taxId: entity.taxId,
    baseCurrency: entity.baseCurrency,
    country: entity.country,
    color: entity.color,
    notes: entity.notes,
  });

  const owner = fullEntity?.owner ?? null;
  const memberships = (fullEntity?.memberships ?? []).map((m) => ({
    id: m.id,
    role: m.role,
    createdAt: m.createdAt.toISOString(),
    user: m.user,
  }));

  const rateRows = rates.map((r) => ({
    id: r.id,
    baseCurrency: r.baseCurrency,
    quoteCurrency: r.quoteCurrency,
    rate: toNumber(r.rate),
    date: r.date.toISOString(),
    source: r.source,
  }));

  return (
    <>
      <PageHeader
        title="Configurações"
        description="Dados da entidade, taxas de câmbio e permissões de acesso."
      />

      <SettingsManager
        currentUserId={user.id}
        role={role}
        entity={entityRow}
        owner={owner}
        memberships={memberships}
        rates={rateRows}
      />
    </>
  );
}
