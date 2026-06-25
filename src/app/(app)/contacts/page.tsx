import { Users } from "lucide-react";
import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { toNumber } from "@/lib/money";
import { serialize } from "@/lib/serialize";
import { PageHeader, StatCard } from "@/components/ui";
import { ContactsManager } from "@/components/contacts/contacts-manager";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const { entity, role } = await getActiveContext();

  const [contacts, totals] = await Promise.all([
    prisma.contact.findMany({
      where: { entityId: entity.id },
      orderBy: [{ name: "asc" }],
      include: { _count: { select: { transactions: true } } },
    }),
    prisma.transaction.groupBy({
      by: ["contactId"],
      where: { entityId: entity.id, contactId: { not: null } },
      _sum: { convertedAmount: true },
    }),
  ]);

  // Mapa contactId -> total movimentado (em moeda base, somando convertedAmount).
  const totalByContact = new Map<string, number>();
  for (const row of totals) {
    if (row.contactId) {
      totalByContact.set(row.contactId, toNumber(row._sum.convertedAmount));
    }
  }

  const rows = contacts.map((c) => ({
    ...serialize(c),
    transactionCount: c._count.transactions,
    totalMoved: totalByContact.get(c.id) ?? 0,
  }));

  const customers = rows.filter(
    (c) => c.type === "CUSTOMER" || c.type === "BOTH",
  ).length;
  const suppliers = rows.filter(
    (c) => c.type === "SUPPLIER" || c.type === "BOTH",
  ).length;

  return (
    <>
      <PageHeader
        title="Contatos"
        description="Clientes e fornecedores vinculados aos seus lançamentos."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Contatos"
          value={String(rows.length)}
          hint="Total cadastrado"
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard label="Clientes" value={String(customers)} hint="Inclui ambos" />
        <StatCard label="Fornecedores" value={String(suppliers)} hint="Inclui ambos" />
      </div>

      <ContactsManager
        entityId={entity.id}
        baseCurrency={entity.baseCurrency}
        canWrite={role !== "VIEWER"}
        contacts={rows}
      />
    </>
  );
}
