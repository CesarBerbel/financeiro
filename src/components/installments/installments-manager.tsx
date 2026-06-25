"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Pencil,
  Trash2,
  Layers,
  ChevronDown,
  ChevronRight,
  CalendarClock,
  Zap,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  Modal,
  Input,
  MoneyInput,
  Select,
  Field,
  Textarea,
  Badge,
  StatusBadge,
  Spinner,
  EmptyState,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
  optionsFromMap,
} from "@/components/ui";
import { apiPost, apiPatch, apiDelete } from "@/lib/client";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  TRANSACTION_TYPES,
  FREQUENCIES,
  CURRENCY_CATALOG,
  REALIZED_STATUSES,
  type Frequency,
  type TransactionStatus,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

// Frequências permitidas em parcelamentos (subconjunto de FREQUENCIES).
const INSTALLMENT_FREQUENCIES: Partial<Record<Frequency, string>> = {
  WEEKLY: FREQUENCIES.WEEKLY,
  BIWEEKLY: FREQUENCIES.BIWEEKLY,
  MONTHLY: FREQUENCIES.MONTHLY,
  BIMONTHLY: FREQUENCIES.BIMONTHLY,
  QUARTERLY: FREQUENCIES.QUARTERLY,
  SEMIANNUAL: FREQUENCIES.SEMIANNUAL,
  ANNUAL: FREQUENCIES.ANNUAL,
};

interface InstallmentRow {
  id: string;
  installmentNumber: number | null;
  description: string;
  status: string;
  dueDate: string | null;
  paymentDate: string | null;
  originalAmount: number;
  originalCurrency: string;
}

interface PlanRow {
  id: string;
  description: string;
  type: string;
  totalAmount: number;
  currency: string;
  installmentsCount: number;
  firstDueDate: string;
  frequency: string;
  interval: number;
  accountId: string | null;
  categoryId: string | null;
  contactId: string | null;
  status: string;
  notes: string | null;
  paidCount: number;
  pendingCount: number;
  installments: InstallmentRow[];
}

interface RefItem {
  id: string;
  name: string;
}
interface AccountItem extends RefItem {
  currency: string;
}
interface CategoryItem extends RefItem {
  kind: string;
}

export function InstallmentsManager({
  entityId,
  baseCurrency,
  plans,
  accounts,
  categories,
  contacts,
  canWrite,
}: {
  entityId: string;
  baseCurrency: string;
  plans: PlanRow[];
  accounts: AccountItem[];
  categories: CategoryItem[];
  contacts: RefItem[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PlanRow | null>(null);

  function openNew() {
    setEditing(null);
    setOpen(true);
  }
  function openEdit(plan: PlanRow) {
    setEditing(plan);
    setOpen(true);
  }

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> Novo parcelamento
          </Button>
        </div>
      )}

      {plans.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-10 w-10" />}
          title="Nenhum parcelamento cadastrado"
          description="Divida uma compra ou recebimento em várias parcelas e acompanhe o pagamento."
          action={
            canWrite ? (
              <Button onClick={openNew}>
                <Plus className="h-4 w-4" /> Novo parcelamento
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              baseCurrency={baseCurrency}
              canWrite={canWrite}
              onEdit={() => openEdit(plan)}
              onChanged={() => router.refresh()}
            />
          ))}
        </div>
      )}

      {open && (
        <PlanFormModal
          entityId={entityId}
          baseCurrency={baseCurrency}
          plan={editing}
          accounts={accounts}
          categories={categories}
          contacts={contacts}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function PlanCard({
  plan,
  baseCurrency,
  canWrite,
  onEdit,
  onChanged,
}: {
  plan: PlanRow;
  baseCurrency: string;
  canWrite: boolean;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const isCanceled = plan.status === "CANCELED";
  const isCompleted = plan.status === "COMPLETED";

  // Valor de referência da parcela (primeira parcela; última pode diferir centavos).
  const installmentValue =
    plan.installments[0]?.originalAmount ??
    plan.totalAmount / Math.max(1, plan.installmentsCount);

  // Próxima parcela ainda não paga.
  const nextInstallment = plan.installments.find(
    (i) => !REALIZED_STATUSES.includes(i.status as TransactionStatus) && i.status !== "CANCELED",
  );

  const progressPct =
    plan.installmentsCount > 0
      ? Math.round((plan.paidCount / plan.installmentsCount) * 100)
      : 0;

  async function remove() {
    if (
      !confirm(
        `Cancelar o parcelamento "${plan.description}"? As parcelas previstas (não confirmadas) serão removidas; as confirmadas serão mantidas.`,
      )
    )
      return;
    setBusy(true);
    try {
      await apiDelete(`/api/installments/${plan.id}`);
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card className={cn(isCanceled && "opacity-60")}>
      <CardContent className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-start gap-2 text-left"
          >
            <span className="mt-0.5 text-muted-foreground">
              {expanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </span>
            <div>
              <p className="font-medium leading-tight">{plan.description}</p>
              <p className="text-xs text-muted-foreground">
                {TRANSACTION_TYPES[plan.type as "INCOME" | "EXPENSE"] ?? plan.type} ·{" "}
                {FREQUENCIES[plan.frequency as Frequency] ?? plan.frequency}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <Badge variant={isCompleted ? "success" : isCanceled ? "muted" : "default"}>
              {isCompleted ? "Concluído" : isCanceled ? "Cancelado" : "Ativo"}
            </Badge>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric label="Total" value={formatCurrency(plan.totalAmount, plan.currency)} />
          <Metric
            label="Parcela"
            value={`${plan.installmentsCount}× ${formatCurrency(installmentValue, plan.currency)}`}
          />
          <Metric
            label="Progresso"
            value={`${plan.paidCount}/${plan.installmentsCount} pagas`}
            hint={`${progressPct}%`}
          />
          <Metric
            label="Próxima"
            value={
              nextInstallment?.dueDate ? formatDate(nextInstallment.dueDate) : "—"
            }
          />
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {plan.currency !== baseCurrency && (
          <p className="mt-2 text-xs text-muted-foreground">
            Moeda do plano: {plan.currency} · base da entidade: {baseCurrency}
          </p>
        )}

        {canWrite && !isCanceled && (
          <div className="mt-3 flex gap-1 border-t pt-3">
            <Button variant="ghost" size="sm" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" /> Editar
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={remove}
              disabled={busy}
            >
              {busy ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />} Cancelar
            </Button>
          </div>
        )}

        {expanded && (
          <div className="mt-3 border-t pt-3">
            <Table>
              <THead>
                <TR>
                  <TH>#</TH>
                  <TH>Vencimento</TH>
                  <TH className="text-right">Valor</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Ações</TH>
                </TR>
              </THead>
              <TBody>
                {plan.installments.map((inst) => (
                  <InstallmentRowView
                    key={inst.id}
                    planId={plan.id}
                    inst={inst}
                    canWrite={canWrite && !isCanceled}
                    onChanged={onChanged}
                  />
                ))}
              </TBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function InstallmentRowView({
  planId,
  inst,
  canWrite,
  onChanged,
}: {
  planId: string;
  inst: InstallmentRow;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const isPaid = REALIZED_STATUSES.includes(inst.status as TransactionStatus);

  async function confirm() {
    setBusy(true);
    try {
      await apiPost(`/api/installments/${planId}/anticipate`, {
        installmentNumber: inst.installmentNumber,
      });
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <TR>
      <TD className="font-medium tabular-nums">{inst.installmentNumber ?? "—"}</TD>
      <TD className="whitespace-nowrap">
        <span className="inline-flex items-center gap-1">
          <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" />
          {formatDate(inst.dueDate)}
        </span>
      </TD>
      <TD className="text-right tabular-nums">
        {formatCurrency(inst.originalAmount, inst.originalCurrency)}
      </TD>
      <TD>
        <StatusBadge status={inst.status} />
      </TD>
      <TD className="text-right">
        {canWrite && !isPaid && inst.status !== "CANCELED" ? (
          <Button variant="outline" size="sm" onClick={confirm} disabled={busy}>
            {busy ? <Spinner /> : <Zap className="h-3.5 w-3.5" />} Pagar/Antecipar
          </Button>
        ) : isPaid && inst.paymentDate ? (
          <span className="text-xs text-muted-foreground">
            pago em {formatDate(inst.paymentDate)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </TD>
    </TR>
  );
}

function PlanFormModal({
  entityId,
  baseCurrency,
  plan,
  accounts,
  categories,
  contacts,
  onClose,
  onSaved,
}: {
  entityId: string;
  baseCurrency: string;
  plan: PlanRow | null;
  accounts: AccountItem[];
  categories: CategoryItem[];
  contacts: RefItem[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const editingExisting = plan !== null;
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [type, setType] = React.useState<string>(plan?.type ?? "EXPENSE");
  const [currency, setCurrency] = React.useState<string>(plan?.currency ?? baseCurrency);
  const [totalAmount, setTotalAmount] = React.useState<string>(
    plan ? String(plan.totalAmount) : "",
  );
  const [installmentsCount, setInstallmentsCount] = React.useState<string>(
    plan ? String(plan.installmentsCount) : "12",
  );

  const total = Number(totalAmount);
  const count = Number(installmentsCount);
  const perInstallment =
    Number.isFinite(total) && Number.isFinite(count) && count > 0
      ? total / count
      : 0;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;
    for (const k of ["accountId", "categoryId", "contactId", "notes"]) {
      if (body[k] === "") body[k] = null;
    }
    try {
      if (editingExisting) {
        // Em edição só propagamos campos editáveis (não regeramos parcelas).
        await apiPatch(`/api/installments/${plan.id}`, {
          description: body.description,
          accountId: body.accountId,
          categoryId: body.categoryId,
          contactId: body.contactId,
          notes: body.notes,
        });
      } else {
        await apiPost("/api/installments", body);
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editingExisting ? "Editar parcelamento" : "Novo parcelamento"}
      description={
        editingExisting
          ? "Alterações de descrição/categoria/conta/contato são propagadas às parcelas previstas."
          : "As parcelas serão geradas automaticamente como lançamentos previstos."
      }
    >
      <form id="installment-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Descrição" required>
          <Input
            name="description"
            defaultValue={plan?.description}
            required
            placeholder="Ex.: Notebook em 10x, Honorários em 6x"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo" required>
            <Select
              name="type"
              value={type}
              onChange={(e) => setType(e.target.value)}
              disabled={editingExisting}
            >
              <option value="EXPENSE">{TRANSACTION_TYPES.EXPENSE}</option>
              <option value="INCOME">{TRANSACTION_TYPES.INCOME}</option>
            </Select>
          </Field>
          <Field label="Moeda" required>
            <Select
              name="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              disabled={editingExisting}
            >
              {CURRENCY_CATALOG.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Valor total" required>
            <MoneyInput
              name="totalAmount"
              currency={currency}
              required
              value={totalAmount}
              onValueChange={setTotalAmount}
              disabled={editingExisting}
            />
          </Field>
          <Field label="Nº de parcelas" required>
            <Input
              name="installmentsCount"
              type="number"
              min={1}
              step={1}
              required
              value={installmentsCount}
              onChange={(e) => setInstallmentsCount(e.target.value)}
              disabled={editingExisting}
            />
          </Field>
        </div>

        {!editingExisting && (
          <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Valor por parcela: </span>
            <span className="font-semibold tabular-nums">
              {count > 0
                ? `${count}× ${formatCurrency(perInstallment, currency)}`
                : "—"}
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Primeiro vencimento" required>
            <Input
              name="firstDueDate"
              type="date"
              required
              defaultValue={plan ? plan.firstDueDate.slice(0, 10) : ""}
              disabled={editingExisting}
            />
          </Field>
          <Field label="Frequência" required>
            <Select
              name="frequency"
              defaultValue={plan?.frequency ?? "MONTHLY"}
              disabled={editingExisting}
            >
              {optionsFromMap(INSTALLMENT_FREQUENCIES as Record<string, string>)}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={type === "EXPENSE" ? "Conta de pagamento" : "Conta de recebimento"}>
            <Select name="accountId" defaultValue={plan?.accountId ?? ""}>
              <option value="">— Sem conta —</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Categoria">
            <Select name="categoryId" defaultValue={plan?.categoryId ?? ""}>
              <option value="">— Sem categoria —</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="Contato (cliente/fornecedor)">
          <Select name="contactId" defaultValue={plan?.contactId ?? ""}>
            <option value="">— Sem contato —</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Observações">
          <Textarea name="notes" defaultValue={plan?.notes ?? ""} rows={2} />
        </Field>

        {error && (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" form="installment-form" disabled={loading}>
          {loading && <Spinner />}{" "}
          {editingExisting ? "Salvar" : "Criar parcelamento"}
        </Button>
      </div>
    </Modal>
  );
}
