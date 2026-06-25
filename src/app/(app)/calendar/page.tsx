import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { toNumber } from "@/lib/money";
import { PageHeader } from "@/components/ui";
import {
  startOfMonthUtc,
  endOfMonthUtc,
  utcDate,
} from "@/lib/utils";
import { FinancialCalendar } from "@/components/calendar/financial-calendar";

export const dynamic = "force-dynamic";

/** Resolve "YYYY-MM" -> mês (Date UTC no dia 1). Default: mês atual. */
function resolveMonth(raw: string | undefined): Date {
  if (raw && /^\d{4}-\d{2}$/.test(raw)) {
    const [y, m] = raw.split("-").map(Number);
    if (y && m >= 1 && m <= 12) return utcDate(y, m, 1);
  }
  const now = new Date();
  return utcDate(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: { month?: string };
}) {
  const { entity, role } = await getActiveContext();

  const monthStart = resolveMonth(searchParams.month);
  const monthKey = `${monthStart.getUTCFullYear()}-${String(
    monthStart.getUTCMonth() + 1,
  ).padStart(2, "0")}`;

  // Janela do mês: do dia 1 (meia-noite UTC) até o fim do último dia do mês,
  // cobrindo qualquer hora armazenada no último dia.
  const rangeStart = startOfMonthUtc(monthStart);
  const lastDay = endOfMonthUtc(monthStart);
  const rangeEnd = new Date(
    Date.UTC(
      lastDay.getUTCFullYear(),
      lastDay.getUTCMonth(),
      lastDay.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );

  // Lançamentos cuja data de vencimento OU competência caia no mês.
  const transactions = await prisma.transaction.findMany({
    where: {
      entityId: entity.id,
      status: { in: ["PLANNED", "OVERDUE", "CONFIRMED", "RECONCILED"] },
      OR: [
        { dueDate: { gte: rangeStart, lte: rangeEnd } },
        { competenceDate: { gte: rangeStart, lte: rangeEnd } },
      ],
    },
    include: {
      sourceAccount: true,
      destAccount: true,
      category: true,
    },
    orderBy: [{ dueDate: "asc" }, { competenceDate: "asc" }],
  });

  const items = transactions.map((t) => ({
    id: t.id,
    type: t.type,
    status: t.status,
    description: t.description,
    competenceDate: serialize(t.competenceDate),
    dueDate: t.dueDate ? serialize(t.dueDate) : null,
    paymentDate: t.paymentDate ? serialize(t.paymentDate) : null,
    originalAmount: toNumber(t.originalAmount),
    originalCurrency: t.originalCurrency,
    convertedAmount: toNumber(t.convertedAmount),
    convertedCurrency: t.convertedCurrency,
    sourceAccountId: t.sourceAccountId,
    sourceAccountName: t.sourceAccount?.name ?? null,
    destAccountId: t.destAccountId,
    destAccountName: t.destAccount?.name ?? null,
    categoryName: t.category?.name ?? null,
    categoryColor: t.category?.color ?? null,
  }));

  return (
    <>
      <PageHeader
        title="Calendário financeiro"
        description="Visualize vencimentos e recebimentos do mês, confirme pagamentos e reagende lançamentos."
      />

      <FinancialCalendar
        month={monthKey}
        items={items}
        baseCurrency={entity.baseCurrency}
        canWrite={role !== "VIEWER"}
      />
    </>
  );
}
