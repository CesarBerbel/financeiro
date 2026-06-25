import { Wallet } from "lucide-react";
import { getActiveContext } from "@/lib/access";
import { getEntityBalances } from "@/lib/balance";
import { toNumber } from "@/lib/money";
import { serialize } from "@/lib/serialize";
import { PageHeader, StatCard } from "@/components/ui";
import { formatCurrency } from "@/lib/format";
import { AccountsManager } from "@/components/accounts/accounts-manager";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const { entity, role } = await getActiveContext();
  const balances = await getEntityBalances(entity.id, { includeArchived: true });

  const rows = balances.rows.map((r) => ({
    ...serialize(r.account),
    balance: toNumber(r.balance),
    balanceInBase: toNumber(r.balanceInBase),
  }));

  const activeCount = rows.filter((r) => r.status === "ACTIVE").length;

  return (
    <>
      <PageHeader
        title="Contas"
        description="Bancos, carteiras, cartões, contas internacionais, investimentos e cripto."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Patrimônio consolidado"
          value={formatCurrency(toNumber(balances.totalInBase), entity.baseCurrency)}
          hint={`Convertido para ${entity.baseCurrency}`}
          icon={<Wallet className="h-4 w-4" />}
          accent={balances.totalInBase.isNegative() ? "destructive" : "success"}
        />
        <StatCard label="Contas ativas" value={String(activeCount)} hint={`${rows.length} no total`} />
        <StatCard
          label="Moedas"
          value={String(Object.keys(balances.byCurrency).length)}
          hint={Object.keys(balances.byCurrency).join(" · ")}
        />
      </div>

      <AccountsManager
        entityId={entity.id}
        baseCurrency={entity.baseCurrency}
        canWrite={role !== "VIEWER"}
        accounts={rows}
      />
    </>
  );
}
