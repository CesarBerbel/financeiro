import { Repeat } from "lucide-react";
import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { toNumber } from "@/lib/money";
import { nextOccurrence } from "@/lib/recurrence";
import { startOfUtcDay } from "@/lib/utils";
import { PageHeader, StatCard } from "@/components/ui";
import { RecurrencesManager } from "@/components/recurrences/recurrences-manager";

export const dynamic = "force-dynamic";

export default async function RecurrencesPage() {
  const { entity, role } = await getActiveContext();

  const [rules, accounts, categories, contacts, costCenters, projects] =
    await Promise.all([
      prisma.recurringRule.findMany({
        where: { entityId: entity.id },
        orderBy: [{ status: "asc" }, { description: "asc" }],
      }),
      prisma.account.findMany({
        where: { entityId: entity.id, status: { not: "ARCHIVED" } },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true, type: true },
      }),
      prisma.category.findMany({
        where: { entityId: entity.id },
        orderBy: { name: "asc" },
        select: { id: true, name: true, kind: true },
      }),
      prisma.contact.findMany({
        where: { entityId: entity.id },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.costCenter.findMany({
        where: { entityId: entity.id },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.project.findMany({
        where: { entityId: entity.id, status: { not: "ARCHIVED" } },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
    ]);

  const today = startOfUtcDay(new Date());
  const ruleRows = rules.map((rule) => ({
    ...serialize(rule),
    amount: rule.amount === null ? null : toNumber(rule.amount),
    nextOccurrence:
      rule.status === "ENDED"
        ? null
        : (() => {
            const next = nextOccurrence(rule, today);
            return next ? next.toISOString() : null;
          })(),
  }));

  const activeCount = ruleRows.filter((r) => r.status === "ACTIVE").length;
  const pausedCount = ruleRows.filter((r) => r.status === "PAUSED").length;

  return (
    <>
      <PageHeader
        title="Recorrências"
        description="Contas fixas e lançamentos recorrentes (aluguel, internet, energia, assinaturas, impostos, pró-labore)."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Recorrências ativas"
          value={String(activeCount)}
          hint={`${ruleRows.length} no total`}
          icon={<Repeat className="h-4 w-4" />}
        />
        <StatCard label="Pausadas" value={String(pausedCount)} accent="warning" />
        <StatCard
          label="Encerradas"
          value={String(ruleRows.filter((r) => r.status === "ENDED").length)}
        />
      </div>

      <RecurrencesManager
        entityId={entity.id}
        baseCurrency={entity.baseCurrency}
        canWrite={role !== "VIEWER"}
        rules={ruleRows}
        accounts={serialize(accounts)}
        categories={serialize(categories)}
        contacts={serialize(contacts)}
        costCenters={serialize(costCenters)}
        projects={serialize(projects)}
      />
    </>
  );
}
