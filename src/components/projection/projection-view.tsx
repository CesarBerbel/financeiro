"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  Legend,
} from "recharts";
import {
  Plus,
  Trash2,
  Play,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  Wallet,
  AlertTriangle,
  LineChart as LineChartIcon,
} from "lucide-react";
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Input,
  MoneyInput,
  Select,
  Field,
  Badge,
  Spinner,
  StatCard,
  EmptyState,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
} from "@/components/ui";
import { apiGet, apiPost } from "@/lib/client";
import { formatCurrency, formatDate, formatMonthKey } from "@/lib/format";

type Granularity = "daily" | "weekly" | "monthly";

interface ProjectionPoint {
  date: string;
  label: string;
  inflow: number;
  outflow: number;
  net: number;
  balance: number;
  confirmed: number;
  planned: number;
  overdue: number;
}

interface ProjectionResult {
  baseCurrency: string;
  startingBalance: number;
  endingBalance: number;
  from: string;
  to: string;
  granularity: Granularity;
  points: ProjectionPoint[];
  minBalance: number;
  minBalanceDate: string | null;
}

interface AccountOption {
  id: string;
  name: string;
  currency: string;
  type: string;
}

interface ScenarioAdjustment {
  date: string;
  amount: number;
  label?: string;
}

const GRANULARITY_LABELS: Record<Granularity, string> = {
  daily: "Diária",
  weekly: "Semanal",
  monthly: "Mensal",
};

/** Rótulo legível por bucket conforme a granularidade. */
function pointLabel(p: ProjectionPoint, g: Granularity): string {
  if (g === "monthly") return formatMonthKey(p.label);
  return formatDate(p.date);
}

export function ProjectionView({
  entityId,
  baseCurrency,
  accounts,
  initial,
}: {
  entityId: string;
  baseCurrency: string;
  accounts: AccountOption[];
  initial: ProjectionResult;
}) {
  const [granularity, setGranularity] = React.useState<Granularity>(
    initial.granularity,
  );
  const [accountId, setAccountId] = React.useState<string>("");
  const [from, setFrom] = React.useState<string>("");
  const [to, setTo] = React.useState<string>("");

  const [base, setBase] = React.useState<ProjectionResult>(initial);
  const [scenarioResult, setScenarioResult] =
    React.useState<ProjectionResult | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Cenário (ajustes hipotéticos editáveis).
  const [adjustments, setAdjustments] = React.useState<ScenarioAdjustment[]>([]);
  const [simulating, setSimulating] = React.useState(false);

  function buildQuery(): string {
    const params = new URLSearchParams({ entityId, granularity });
    if (accountId) params.set("accountId", accountId);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return params.toString();
  }

  // Recarrega a projeção base ao alterar filtros.
  const reload = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<ProjectionResult>(
        `/api/projection?${buildQuery()}`,
      );
      setBase(result);
      setScenarioResult(null); // invalida cenário antigo ao mudar filtros
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityId, granularity, accountId, from, to]);

  // Dispara recarga quando filtros mudam (exceto na montagem, que usa initial).
  const mounted = React.useRef(false);
  React.useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    reload();
  }, [reload]);

  async function runScenario() {
    setSimulating(true);
    setError(null);
    try {
      const result = await apiPost<ProjectionResult>("/api/projection", {
        entityId,
        granularity,
        accountId: accountId || undefined,
        from: from || undefined,
        to: to || undefined,
        scenario: adjustments
          .filter((a) => a.date && Number.isFinite(a.amount))
          .map((a) => ({ date: a.date, amount: a.amount, label: a.label })),
      });
      setScenarioResult(result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSimulating(false);
    }
  }

  function clearScenario() {
    setScenarioResult(null);
  }

  function addAdjustment() {
    const today = new Date().toISOString().slice(0, 10);
    setAdjustments((prev) => [...prev, { date: today, amount: 0, label: "" }]);
  }

  function updateAdjustment(
    index: number,
    patch: Partial<ScenarioAdjustment>,
  ) {
    setAdjustments((prev) =>
      prev.map((a, i) => (i === index ? { ...a, ...patch } : a)),
    );
  }

  function removeAdjustment(index: number) {
    setAdjustments((prev) => prev.filter((_, i) => i !== index));
  }

  const active = scenarioResult ?? base;
  const minNegative = active.minBalance < 0;

  // Dados do gráfico: base sempre; cenário sobreposto quando existir.
  const chartData = React.useMemo(() => {
    const map = new Map<
      string,
      { label: string; balance: number; scenario?: number }
    >();
    for (const p of base.points) {
      map.set(p.date, { label: pointLabel(p, base.granularity), balance: p.balance });
    }
    if (scenarioResult) {
      for (const p of scenarioResult.points) {
        const existing = map.get(p.date);
        if (existing) existing.scenario = p.balance;
        else
          map.set(p.date, {
            label: pointLabel(p, scenarioResult.granularity),
            balance: p.balance,
            scenario: p.balance,
          });
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, v]) => v);
  }, [base, scenarioResult]);

  return (
    <div className="space-y-6">
      {/* Filtros */}
      <Card>
        <CardContent className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Granularidade">
              <Select
                value={granularity}
                onChange={(e) => setGranularity(e.target.value as Granularity)}
              >
                {(Object.keys(GRANULARITY_LABELS) as Granularity[]).map((g) => (
                  <option key={g} value={g}>
                    {GRANULARITY_LABELS[g]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Conta">
              <Select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                <option value="">Consolidado (todas)</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Início">
              <Input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field label="Fim (horizonte)">
              <Input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
          </div>
          {loading && (
            <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Recalculando projeção...
            </p>
          )}
          {error && (
            <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Indicadores */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Saldo inicial"
          value={formatCurrency(active.startingBalance, baseCurrency)}
          hint={`Em ${formatDate(active.from)}`}
          icon={<Wallet className="h-4 w-4" />}
          accent={active.startingBalance < 0 ? "destructive" : "default"}
        />
        <StatCard
          label="Saldo final projetado"
          value={formatCurrency(active.endingBalance, baseCurrency)}
          hint={`Em ${formatDate(active.to)}`}
          icon={
            active.endingBalance >= active.startingBalance ? (
              <TrendingUp className="h-4 w-4" />
            ) : (
              <TrendingDown className="h-4 w-4" />
            )
          }
          accent={active.endingBalance < 0 ? "destructive" : "success"}
        />
        <StatCard
          label="Menor saldo no período"
          value={formatCurrency(active.minBalance, baseCurrency)}
          hint={
            active.minBalanceDate
              ? `${minNegative ? "Caixa negativo em " : "Em "}${formatDate(active.minBalanceDate)}`
              : "Sem queda no período"
          }
          icon={
            minNegative ? (
              <AlertTriangle className="h-4 w-4" />
            ) : (
              <TrendingDown className="h-4 w-4" />
            )
          }
          accent={minNegative ? "destructive" : "default"}
        />
      </div>

      {minNegative && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Alerta de caixa: o saldo projetado fica negativo
            {active.minBalanceDate ? ` a partir de ${formatDate(active.minBalanceDate)}` : ""}, atingindo {formatCurrency(active.minBalance, baseCurrency)}.
          </span>
        </div>
      )}

      {/* Gráfico */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LineChartIcon className="h-4 w-4" /> Saldo projetado
          </CardTitle>
          <CardDescription>
            Evolução do saldo consolidado em {baseCurrency}
            {scenarioResult ? " — cenário simulado sobreposto à base." : "."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <EmptyState
              icon={<LineChartIcon className="h-10 w-10" />}
              title="Sem movimentos projetados"
              description="Não há lançamentos previstos ou confirmados neste horizonte."
            />
          ) : (
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 10, right: 16, left: 8, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="balanceFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11 }}
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    width={84}
                    tickFormatter={(v: number) =>
                      formatCurrency(v, baseCurrency, { compact: true })
                    }
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      formatCurrency(Number(value), baseCurrency),
                      name,
                    ]}
                    labelClassName="text-foreground"
                    contentStyle={{
                      borderRadius: 8,
                      border: "1px solid hsl(var(--border))",
                      background: "hsl(var(--card))",
                      fontSize: 12,
                    }}
                  />
                  <Legend />
                  <ReferenceLine y={0} stroke="hsl(var(--destructive))" strokeDasharray="4 4" />
                  <Area
                    type="monotone"
                    dataKey="balance"
                    name="Saldo base"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    fill="url(#balanceFill)"
                    dot={false}
                  />
                  {scenarioResult && (
                    <Line
                      type="monotone"
                      dataKey="scenario"
                      name="Cenário simulado"
                      stroke="hsl(var(--warning))"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      dot={false}
                      connectNulls
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabela por período */}
      <Card>
        <CardHeader>
          <CardTitle>Detalhamento por período</CardTitle>
          <CardDescription>
            Separação entre confirmado, previsto e atrasado em cada período.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {active.points.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhum período com movimento.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Período</TH>
                    <TH className="text-right">Entradas</TH>
                    <TH className="text-right">Saídas</TH>
                    <TH className="text-right">Líquido</TH>
                    <TH className="text-right">Confirmado</TH>
                    <TH className="text-right">Previsto</TH>
                    <TH className="text-right">Atrasado</TH>
                    <TH className="text-right">Saldo</TH>
                  </TR>
                </THead>
                <TBody>
                  {active.points.map((p) => (
                    <TR key={p.date}>
                      <TD className="whitespace-nowrap font-medium">
                        {pointLabel(p, active.granularity)}
                      </TD>
                      <TD className="text-right tabular-nums text-success">
                        {p.inflow ? formatCurrency(p.inflow, baseCurrency) : "—"}
                      </TD>
                      <TD className="text-right tabular-nums text-destructive">
                        {p.outflow ? formatCurrency(p.outflow, baseCurrency) : "—"}
                      </TD>
                      <TD className="text-right tabular-nums">
                        {formatCurrency(p.net, baseCurrency, { sign: true })}
                      </TD>
                      <TD className="text-right tabular-nums text-muted-foreground">
                        {p.confirmed ? formatCurrency(p.confirmed, baseCurrency) : "—"}
                      </TD>
                      <TD className="text-right tabular-nums text-muted-foreground">
                        {p.planned ? formatCurrency(p.planned, baseCurrency) : "—"}
                      </TD>
                      <TD className="text-right tabular-nums">
                        {p.overdue ? (
                          <Badge variant="destructive">
                            {formatCurrency(p.overdue, baseCurrency)}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TD>
                      <TD
                        className={`text-right font-semibold tabular-nums ${
                          p.balance < 0 ? "text-destructive" : "text-foreground"
                        }`}
                      >
                        {formatCurrency(p.balance, baseCurrency)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Simulação de cenário */}
      <Card>
        <CardHeader>
          <CardTitle>Simulação de cenário</CardTitle>
          <CardDescription>
            Adicione ajustes hipotéticos (valor positivo entra, negativo sai) e
            recalcule para comparar com a projeção base.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {adjustments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum ajuste adicionado. Use “Adicionar ajuste” para simular, por
              exemplo, uma venda extra (+) ou uma compra (−).
            </p>
          ) : (
            <div className="space-y-2">
              {adjustments.map((adj, i) => (
                <div
                  key={i}
                  className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-[1fr_auto_1fr_2fr_auto]"
                >
                  <Field label="Data">
                    <Input
                      type="date"
                      value={adj.date}
                      onChange={(e) => updateAdjustment(i, { date: e.target.value })}
                    />
                  </Field>
                  <Field label="Direção">
                    <Select
                      value={adj.amount < 0 ? "out" : "in"}
                      onChange={(e) =>
                        updateAdjustment(i, {
                          amount: (e.target.value === "out" ? -1 : 1) * Math.abs(adj.amount || 0),
                        })
                      }
                    >
                      <option value="in">Entrada (+)</option>
                      <option value="out">Saída (−)</option>
                    </Select>
                  </Field>
                  <Field label="Valor">
                    <MoneyInput
                      currency={baseCurrency}
                      value={Math.abs(Number.isFinite(adj.amount) ? adj.amount : 0)}
                      onValueChange={(raw) =>
                        updateAdjustment(i, {
                          amount: (adj.amount < 0 ? -1 : 1) * Number(raw || 0),
                        })
                      }
                    />
                  </Field>
                  <Field label="Rótulo">
                    <Input
                      value={adj.label ?? ""}
                      placeholder="Ex.: Bônus, compra de equipamento"
                      onChange={(e) => updateAdjustment(i, { label: e.target.value })}
                    />
                  </Field>
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => removeAdjustment(i)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remover
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={addAdjustment}>
              <Plus className="h-4 w-4" /> Adicionar ajuste
            </Button>
            <Button
              type="button"
              onClick={runScenario}
              disabled={simulating || adjustments.length === 0}
            >
              {simulating ? <Spinner /> : <Play className="h-4 w-4" />} Recalcular
              cenário
            </Button>
            {scenarioResult && (
              <Button type="button" variant="ghost" onClick={clearScenario}>
                <RotateCcw className="h-4 w-4" /> Limpar cenário
              </Button>
            )}
          </div>

          {scenarioResult && (
            <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-3">
              <ComparisonStat
                label="Saldo final base"
                value={formatCurrency(base.endingBalance, baseCurrency)}
              />
              <ComparisonStat
                label="Saldo final cenário"
                value={formatCurrency(scenarioResult.endingBalance, baseCurrency)}
                accent={scenarioResult.endingBalance < 0 ? "destructive" : "success"}
              />
              <ComparisonStat
                label="Diferença"
                value={formatCurrency(
                  scenarioResult.endingBalance - base.endingBalance,
                  baseCurrency,
                  { sign: true },
                )}
                accent={
                  scenarioResult.endingBalance - base.endingBalance < 0
                    ? "destructive"
                    : "success"
                }
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ComparisonStat({
  label,
  value,
  accent = "default",
}: {
  label: string;
  value: string;
  accent?: "default" | "success" | "destructive";
}) {
  const color =
    accent === "success"
      ? "text-success"
      : accent === "destructive"
        ? "text-destructive"
        : "text-foreground";
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={`mt-1 text-lg font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}
