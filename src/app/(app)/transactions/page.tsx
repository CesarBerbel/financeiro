import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { startOfMonthUtc, endOfMonthUtc } from "@/lib/utils";
import { PageHeader } from "@/components/ui";
import { TransactionsManager } from "@/components/transactions/transactions-manager";

export const dynamic = "force-dynamic";

export default async function TransactionsPage() {
  const { entity, role } = await getActiveContext();

  const now = new Date();
  const from = startOfMonthUtc(now);
  const to = endOfMonthUtc(now);

  const [transactions, accounts, categories, contacts, projects, costCenters, tags] =
    await Promise.all([
      prisma.transaction.findMany({
        where: {
          entityId: entity.id,
          competenceDate: { gte: from, lte: to },
        },
        include: {
          sourceAccount: true,
          destAccount: true,
          category: true,
          contact: true,
          tags: true,
        },
        orderBy: [{ competenceDate: "desc" }, { createdAt: "desc" }],
        take: 500,
      }),
      prisma.account.findMany({
        where: { entityId: entity.id },
        orderBy: [{ status: "asc" }, { name: "asc" }],
      }),
      prisma.category.findMany({
        where: { entityId: entity.id },
        orderBy: { name: "asc" },
      }),
      prisma.contact.findMany({
        where: { entityId: entity.id },
        orderBy: { name: "asc" },
      }),
      prisma.project.findMany({
        where: { entityId: entity.id },
        orderBy: { name: "asc" },
      }),
      prisma.costCenter.findMany({
        where: { entityId: entity.id },
        orderBy: { name: "asc" },
      }),
      prisma.tag.findMany({
        where: { entityId: entity.id },
        orderBy: { name: "asc" },
      }),
    ]);

  return (
    <>
      <PageHeader
        title="Lançamentos"
        description="Receitas, despesas, transferências, conversões cambiais e movimentos PF↔PJ."
      />

      <TransactionsManager
        entityId={entity.id}
        baseCurrency={entity.baseCurrency}
        canWrite={role !== "VIEWER"}
        initialTransactions={serialize(transactions)}
        accounts={serialize(accounts)}
        categories={serialize(categories)}
        contacts={serialize(contacts)}
        projects={serialize(projects)}
        costCenters={serialize(costCenters)}
        tags={serialize(tags)}
        initialFrom={from.toISOString().slice(0, 10)}
        initialTo={to.toISOString().slice(0, 10)}
      />
    </>
  );
}
