"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  ArrowDownCircle,
  ArrowUpCircle,
  ArrowLeftRight,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import {
  Button,
  Modal,
  Field,
  Input,
  Spinner,
  StatCard,
  StatusBadge,
} from "@/components/ui";
import { apiPost, apiPatch } from "@/lib/client";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  TRANSACTION_TYPES,
  INFLOW_TYPES,
  OUTFLOW_TYPES,
  TRANSFER_LIKE_TYPES,
  label,
  type TransactionType,
} from "@/lib/constants";
import {
  utcDate,
  endOfMonthUtc,
  startOfUtcDay,
  toDateInput,
  cn,
} from "@/lib/utils";

export interface CalendarItem {
  id: string;
  type: string;
  status: string;
  description: string;
  competenceDate: string;
  dueDate: string | null;
  paymentDate: string | null;
  originalAmount: number;
  originalCurrency: string;
  convertedAmount: number;
  convertedCurrency: string;
  sourceAccountId: string | null;
  sourceAccountName: string | null;
  destAccountId: string | null;
  destAccountName: string | null;
  categoryName: string | null;
  categoryColor: string | null;
}

type Flow = "inflow" | "outflow" | "transfer";

function flowOf(type: string): Flow {
  if (INFLOW_TYPES.includes(type as TransactionType)) return "inflow";
  if (OUTFLOW_TYPES.includes(type as TransactionType)) return "outflow";
  if (TRANSFER_LIKE_TYPES.includes(type as TransactionType)) return "transfer";
  // BALANCE_ADJUSTMENT e similares: trata como neutro/transferência visualmente.
  return "transfer";
}

/** Data efetiva do lançamento no calendário: vencimento, senão competência. */
function effectiveDateOf(item: CalendarItem): Date {
  return new Date(item.dueDate ?? item.competenceDate);
}

/** "YYYY-MM" -> Date UTC do dia 1. */
function monthToDate(month: string): Date {
  const [y, m] = month.split("-").map(Number);
  return utcDate(y, m, 1);
}

function shiftMonth(month: string, delta: number): string {
  const d = monthToDate(month);
  const total = d.getUTCMonth() + delta;
  const year = d.getUTCFullYear() + Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  return `${year}-${String(m + 1).padStart(2, "0")}`;
}

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const FLOW_STYLES: Record<
  Flow,
  { chip: string; dot: string }
> = {
  inflow: {
    chip: "bg-success/10 text-success border-success/20 hover:bg-success/20",
    dot: "bg-success",
  },
  outflow: {
    chip: "bg-destructive/10 text-destructive border-destructive/20 hover:bg-destructive/20",
    dot: "bg-destructive",
  },
  transfer: {
    chip: "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20",
    dot: "bg-primary",
  },
};

const FLOW_ICONS: Record<Flow, React.ElementType> = {
  inflow: ArrowDownCircle,
  outflow: ArrowUpCircle,
  transfer: ArrowLeftRight,
};

/** Atrasado: vencido no passado e ainda não confirmado. */
function isOverdue(item: CalendarItem, today: Date): boolean {
  if (item.status === "CONFIRMED" || item.status === "RECONCILED") return false;
  if (!item.dueDate) return false;
  return startOfUtcDay(new Date(item.dueDate)).getTime() < today.getTime();
}

export function FinancialCalendar({
  month,
  items,
  baseCurrency,
  canWrite,
}: {
  month: string;
  items: CalendarItem[];
  baseCurrency: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<CalendarItem | null>(null);

  // "Hoje" em UTC à meia-noite (consistente com as datas puras).
  const today = React.useMemo(() => {
    const now = new Date();
    return utcDate(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
  }, []);

  const monthStart = monthToDate(month);
  const monthEnd = endOfMonthUtc(monthStart);
  const daysInMonth = monthEnd.getUTCDate();
  const monthLabel = `${MONTH_NAMES[monthStart.getUTCMonth()]} de ${monthStart.getUTCFullYear()}`;
  const todayKey = toDateInput(today);

  // Agrupa lançamentos por dia (chave "YYYY-MM-DD") pela data efetiva.
  const byDay = React.useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of items) {
      const key = toDateInput(effectiveDateOf(item));
      const arr = map.get(key);
      if (arr) arr.push(item);
      else map.set(key, [item]);
    }
    return map;
  }, [items]);

  // Resumo do mês (em moeda base). Considera só lançamentos cuja data efetiva
  // cai no mês exibido (um lançamento pode entrar pela competência fora do mês).
  const summary = React.useMemo(() => {
    const ref = monthToDate(month);
    let inflow = 0;
    let outflow = 0;
    let overdue = 0;
    for (const item of items) {
      const eff = effectiveDateOf(item);
      const inMonth =
        eff.getUTCFullYear() === ref.getUTCFullYear() &&
        eff.getUTCMonth() === ref.getUTCMonth();
      if (!inMonth) continue;
      const flow = flowOf(item.type);
      const amount = Math.abs(item.convertedAmount);
      if (flow === "inflow") inflow += amount;
      else if (flow === "outflow") outflow += amount;
      if (isOverdue(item, today)) overdue += amount;
    }
    return { inflow, outflow, overdue };
  }, [items, month, today]);

  // Grade: começa na segunda-feira da semana do dia 1.
  // getUTCDay(): 0=Dom..6=Sáb. Queremos 0=Seg..6=Dom -> (day+6)%7.
  const leadingBlanks = (monthStart.getUTCDay() + 6) % 7;
  const cells: ({ day: number; key: string } | null)[] = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const date = utcDate(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, d);
    cells.push({ day: d, key: toDateInput(date) });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  function goToMonth(target: string) {
    router.push(`/calendar?month=${target}`);
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="A receber no mês"
          value={formatCurrency(summary.inflow, baseCurrency)}
          hint="Receitas previstas e confirmadas"
          icon={<ArrowDownCircle className="h-4 w-4" />}
          accent="success"
        />
        <StatCard
          label="A pagar no mês"
          value={formatCurrency(summary.outflow, baseCurrency)}
          hint="Despesas previstas e confirmadas"
          icon={<ArrowUpCircle className="h-4 w-4" />}
          accent="default"
        />
        <StatCard
          label="Em atraso"
          value={formatCurrency(summary.overdue, baseCurrency)}
          hint="Vencidos não confirmados"
          icon={<AlertTriangle className="h-4 w-4" />}
          accent={summary.overdue > 0 ? "destructive" : "default"}
        />
      </div>

      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b p-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold capitalize">{monthLabel}</h2>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label="Mês anterior"
              onClick={() => goToMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const now = new Date();
                goToMonth(
                  `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`,
                );
              }}
            >
              Hoje
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Próximo mês"
              onClick={() => goToMonth(shiftMonth(month, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-medium text-muted-foreground">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-2">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {cells.map((cell, idx) => {
            if (!cell) {
              return (
                <div
                  key={`blank-${idx}`}
                  className="min-h-[96px] border-b border-r bg-muted/20 last:border-r-0"
                />
              );
            }
            const dayItems = byDay.get(cell.key) ?? [];
            const isToday = cell.key === todayKey;
            const isLastCol = (idx + 1) % 7 === 0;
            return (
              <div
                key={cell.key}
                className={cn(
                  "min-h-[96px] border-b border-r p-1.5 align-top",
                  isLastCol && "border-r-0",
                  isToday && "bg-primary/5",
                )}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium",
                      isToday
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {cell.day}
                  </span>
                  {dayItems.length > 0 && (
                    <span className="text-[10px] tabular-nums text-muted-foreground">
                      {dayItems.length}
                    </span>
                  )}
                </div>
                <div className="space-y-1">
                  {dayItems.map((item) => (
                    <DayChip
                      key={item.id}
                      item={item}
                      overdue={isOverdue(item, today)}
                      onClick={() => setSelected(item)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {selected && (
        <TransactionModal
          item={selected}
          baseCurrency={baseCurrency}
          canWrite={canWrite}
          today={today}
          overdue={isOverdue(selected, today)}
          onClose={() => setSelected(null)}
          onDone={() => {
            setSelected(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function DayChip({
  item,
  overdue,
  onClick,
}: {
  item: CalendarItem;
  overdue: boolean;
  onClick: () => void;
}) {
  const flow = flowOf(item.type);
  const styles = FLOW_STYLES[flow];
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${item.description} · ${formatCurrency(item.originalAmount, item.originalCurrency)}`}
      className={cn(
        "flex w-full items-center gap-1 rounded-md border px-1.5 py-1 text-left text-[11px] leading-tight transition-colors",
        overdue
          ? "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20"
          : styles.chip,
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          overdue ? "bg-destructive" : styles.dot,
        )}
      />
      <span className="min-w-0 flex-1 truncate font-medium">{item.description}</span>
      <span className="shrink-0 tabular-nums">
        {formatCurrency(item.originalAmount, item.originalCurrency, { compact: true })}
      </span>
    </button>
  );
}

function TransactionModal({
  item,
  baseCurrency,
  canWrite,
  today,
  overdue,
  onClose,
  onDone,
}: {
  item: CalendarItem;
  baseCurrency: string;
  canWrite: boolean;
  today: Date;
  overdue: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [error, setError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [rescheduling, setRescheduling] = React.useState(false);
  const [showReschedule, setShowReschedule] = React.useState(false);

  const todayInput = toDateInput(today);
  const [paymentDate, setPaymentDate] = React.useState(todayInput);
  const [newDueDate, setNewDueDate] = React.useState(
    item.dueDate ? toDateInput(new Date(item.dueDate)) : todayInput,
  );

  const flow = flowOf(item.type);
  const FlowIcon = FLOW_ICONS[flow];
  const isSettleable =
    item.status === "PLANNED" || item.status === "OVERDUE";

  async function confirmPayment() {
    setError(null);
    setConfirming(true);
    try {
      // O servidor resolve a entidade a partir do próprio lançamento (id na URL).
      await apiPost(`/api/transactions/${item.id}/confirm`, {
        paymentDate,
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setConfirming(false);
    }
  }

  async function reschedule() {
    setError(null);
    setRescheduling(true);
    try {
      await apiPatch(`/api/transactions/${item.id}`, {
        dueDate: newDueDate,
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setRescheduling(false);
    }
  }

  const busy = confirming || rescheduling;

  return (
    <Modal
      open
      onClose={onClose}
      title={item.description}
      description={label(TRANSACTION_TYPES, item.type)}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <FlowIcon className="h-4 w-4" />
            {label(TRANSACTION_TYPES, item.type)}
          </span>
          <StatusBadge status={overdue ? "OVERDUE" : item.status} />
        </div>

        <div className="rounded-lg border bg-muted/30 p-3">
          <p
            className={cn(
              "text-2xl font-bold tabular-nums",
              flow === "inflow" && "text-success",
              flow === "outflow" && "text-destructive",
            )}
          >
            {formatCurrency(item.originalAmount, item.originalCurrency)}
          </p>
          {item.originalCurrency !== baseCurrency && (
            <p className="text-xs text-muted-foreground">
              ≈ {formatCurrency(item.convertedAmount, item.convertedCurrency)}
            </p>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <DetailRow label="Competência" value={formatDate(item.competenceDate)} />
          <DetailRow
            label="Vencimento"
            value={formatDate(item.dueDate)}
            valueClassName={overdue ? "text-destructive font-medium" : undefined}
          />
          {item.paymentDate && (
            <DetailRow label="Pagamento" value={formatDate(item.paymentDate)} />
          )}
          {item.categoryName && (
            <DetailRow label="Categoria" value={item.categoryName} />
          )}
          {item.sourceAccountName && (
            <DetailRow label="Conta de origem" value={item.sourceAccountName} />
          )}
          {item.destAccountName && (
            <DetailRow label="Conta de destino" value={item.destAccountName} />
          )}
        </dl>

        {overdue && (
          <p className="flex items-center gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Lançamento vencido e ainda não confirmado.
          </p>
        )}

        {canWrite && isSettleable && (
          <div className="space-y-3 rounded-lg border p-3">
            <Field label="Data do pagamento">
              <Input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                disabled={busy}
              />
            </Field>
            <Button
              variant="success"
              className="w-full"
              onClick={confirmPayment}
              disabled={busy}
            >
              {confirming ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />}
              Confirmar pagamento
            </Button>
          </div>
        )}

        {canWrite && isSettleable && (
          <div className="space-y-3 rounded-lg border p-3">
            {!showReschedule ? (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => setShowReschedule(true)}
                disabled={busy}
              >
                <CalendarDays className="h-4 w-4" />
                Reagendar
              </Button>
            ) : (
              <>
                <Field label="Novo vencimento">
                  <Input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    disabled={busy}
                  />
                </Field>
                <Button
                  variant="default"
                  className="w-full"
                  onClick={reschedule}
                  disabled={busy}
                >
                  {rescheduling ? <Spinner /> : <CalendarDays className="h-4 w-4" />}
                  Salvar novo vencimento
                </Button>
              </>
            )}
          </div>
        )}

        {error && (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <div className="mt-5 flex justify-end">
        <Button variant="outline" type="button" onClick={onClose} disabled={busy}>
          Fechar
        </Button>
      </div>
    </Modal>
  );
}

function DetailRow({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("tabular-nums", valueClassName)}>{value}</dd>
    </div>
  );
}
