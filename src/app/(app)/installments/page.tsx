import { CreditCard, Layers, CircleCheck } from "lucide-react";
import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { toNumber } from "@/lib/money";
import { serialize } from "@/lib/serialize";
import { PageHeader, StatCard } from "@/components/ui";
import { formatCurrency } from "@/lib/format";
import { REALIZED_STATUSES } from "@/lib/constants";
import { InstallmentsManager } from "@/components/installments/installments-manager";

export const dynamic = "force-dynamic";

export default async function InstallmentsPage() {
  const { entity, role } = await getActiveContext();

  const [plans, accounts, categories, contacts, grouped] = await Promise.all([
    prisma.installmentPlan.findMany({
      where: { entityId: entity.id },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        account: true,
        category: true,
        contact: true,
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    }),
    prisma.account.findMany({
      where: { entityId: entity.id, status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({
      where: { entityId: entity.id },
      orderBy: { name: "asc" },
    }),
    prisma.contact.findMany({
      where: { entityId: entity.id },
      orderBy: { name: "asc" },
    }),
    prisma.transaction.groupBy({
      by: ["installmentPlanId", "status"],
      where: { entityId: entity.id, installmentPlanId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const rows = plans.map((plan) => {
    const stats = grouped.filter((g) => g.installmentPlanId === plan.id);
    let paidCount = 0;
    let pendingCount = 0;
    for (const s of stats) {
      const c = s._count._all;
      if (REALIZED_STATUSES.includes(s.status as never)) paidCount += c;
      else if (s.status !== "CANCELED") pendingCount += c;
    }
    // Soma das parcelas convertidas para a moeda base (relatório consolidado).
    const totalInBase = plan.installments
      .filter((tx) => tx.status !== "CANCELED")
      .reduce((acc, tx) => acc + toNumber(tx.convertedAmount), 0);
    return {
      ...serialize(plan),
      totalAmount: toNumber(plan.totalAmount),
      totalInBase,
      paidCount,
      pendingCount,
    };
  });

  const activeCount = rows.filter((p) => p.status === "ACTIVE").length;
  const totalActiveInBase = rows
    .filter((p) => p.status === "ACTIVE")
    .reduce((acc, p) => acc + p.totalInBase, 0);
  const completedCount = rows.filter((p) => p.status === "COMPLETED").length;

  return (
    <>
      <PageHeader
        title="Parcelamentos"
        description="Compras e recebimentos divididos em parcelas, com geração automática dos lançamentos previstos."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Planos ativos"
          value={String(activeCount)}
          hint={`${rows.length} no total`}
          icon={<Layers className="h-4 w-4" />}
        />
        <StatCard
          label="Total em planos ativos"
          value={formatCurrency(totalActiveInBase, entity.baseCurrency)}
          hint={`Convertido para ${entity.baseCurrency}`}
          icon={<CreditCard className="h-4 w-4" />}
        />
        <StatCard
          label="Concluídos"
          value={String(completedCount)}
          icon={<CircleCheck className="h-4 w-4" />}
          accent="success"
        />
      </div>

      <InstallmentsManager
        entityId={entity.id}
        baseCurrency={entity.baseCurrency}
        canWrite={role !== "VIEWER"}
        plans={rows}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        categories={categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind }))}
        contacts={contacts.map((c) => ({ id: c.id, name: c.name }))}
      />
    </>
  );
}
