import { BarChart3 } from "lucide-react";
import { getActiveContext } from "@/lib/access";
import { PageHeader } from "@/components/ui";
import { formatMonthKey } from "@/lib/format";
import {
  resolvePeriod,
  normalizeTab,
  getCashflow,
  getPlanActual,
  getExpensesByCategory,
  getIncomeBySource,
  getDre,
  getCurrencyReport,
} from "./_data";
import { ReportsToolbar } from "@/components/reports/reports-toolbar";
import { CashflowReportView } from "@/components/reports/cashflow-report";
import { PlanActualReportView } from "@/components/reports/plan-actual-report";
import { GroupBreakdownView } from "@/components/reports/group-breakdown";
import { DreReportView } from "@/components/reports/dre-report";
import { CurrencyReportView } from "@/components/reports/currency-report";

export const dynamic = "force-dynamic";

interface SearchParams {
  tab?: string;
  from?: string;
  to?: string;
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { entity } = await getActiveContext();
  const tab = normalizeTab(searchParams.tab);
  const period = resolvePeriod(searchParams.from, searchParams.to);
  const base = entity.baseCurrency;

  const periodLabel = `${formatMonthKey(period.fromInput.slice(0, 7))} a ${formatMonthKey(
    period.toInput.slice(0, 7),
  )}`;

  return (
    <>
      <PageHeader
        title="Relatórios"
        description={`Análise financeira pessoal, empresarial e multi-moeda · ${periodLabel}`}
      />

      <ReportsToolbar
        activeTab={tab}
        from={period.fromInput}
        to={period.toInput}
      />

      {tab === "fluxo" && (
        <CashflowReportView
          report={await getCashflow(entity.id, period)}
          currency={base}
        />
      )}

      {tab === "previsto-realizado" && (
        <PlanActualReportView
          report={await getPlanActual(entity.id, period)}
          currency={base}
        />
      )}

      {tab === "categorias" && (
        <GroupBreakdownView
          report={await getExpensesByCategory(entity.id, period)}
          currency={base}
          title="Gastos por categoria"
          description={`Despesas confirmadas agrupadas por categoria. Valores em ${base}.`}
          totalLabel="Total de gastos"
          nameHeader="Categoria"
          accent="destructive"
          emptyTitle="Nenhuma despesa no período"
        />
      )}

      {tab === "fontes" && (
        <GroupBreakdownView
          report={await getIncomeBySource(entity.id, period)}
          currency={base}
          title="Receitas por fonte"
          description={`Receitas confirmadas agrupadas por contato (ou categoria). Valores em ${base}.`}
          totalLabel="Total de receitas"
          nameHeader="Fonte"
          accent="success"
          emptyTitle="Nenhuma receita no período"
        />
      )}

      {tab === "dre" && (
        <DreReportView
          report={await getDre(entity.id, period)}
          currency={base}
          isPJ={entity.type === "PJ"}
        />
      )}

      {tab === "moedas" && (
        <CurrencyReportView
          report={await getCurrencyReport(entity.id, period)}
          currency={base}
        />
      )}

      <p className="flex items-center gap-1.5 pt-2 text-xs text-muted-foreground">
        <BarChart3 className="h-3.5 w-3.5" />
        Relatórios consideram apenas lançamentos não cancelados; transferências
        não contam como receita ou despesa.
      </p>
    </>
  );
}
