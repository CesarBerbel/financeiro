"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Pencil,
  Repeat,
  Pause,
  Play,
  Square,
  ArrowDownCircle,
  ArrowUpCircle,
  ArrowLeftRight,
  Coins,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  Modal,
  Input,
  MoneyInput,
  Textarea,
  Select,
  Field,
  Badge,
  Spinner,
  optionsFromMap,
  EmptyState,
} from "@/components/ui";
import { apiPost, apiPatch, apiDelete } from "@/lib/client";
import { formatCurrency, formatDate } from "@/lib/format";
import { describeFrequency } from "@/lib/recurrence";
import {
  FREQUENCIES,
  AMOUNT_TYPES,
  WEEKEND_RULES,
  RECURRING_STATUSES,
  CURRENCY_CATALOG,
  TRANSACTION_TYPES,
  type Frequency,
  type RecurringStatus,
} from "@/lib/constants";
import { toDateInput } from "@/lib/utils";
import { cn } from "@/lib/utils";

// --- Tipos de dados serializados vindos do Server Component ---
export interface RecurringRuleRow {
  id: string;
  entityId: string;
  description: string;
  type: string;
  amountType: string;
  amount: number | null;
  currency: string;
  sourceAccountId: string | null;
  destAccountId: string | null;
  categoryId: string | null;
  costCenterId: string | null;
  projectId: string | null;
  contactId: string | null;
  frequency: string;
  interval: number;
  startDate: string;
  endDate: string | null;
  dueDay: number | null;
  weekendRule: string;
  installmentsCount: number | null;
  reminderDaysBefore: number | null;
  status: string;
  notes: string | null;
  nextOccurrence: string | null;
}

interface Option {
  id: string;
  name: string;
}
interface AccountOption extends Option {
  currency: string;
  type: string;
}

// Apenas estes tipos têm conta/moeda de destino.
const DEST_TYPES = ["TRANSFER", "FX_CONVERSION"];

const RECURRING_TYPES: Record<string, string> = {
  INCOME: TRANSACTION_TYPES.INCOME,
  EXPENSE: TRANSACTION_TYPES.EXPENSE,
  TRANSFER: TRANSACTION_TYPES.TRANSFER,
  FX_CONVERSION: TRANSACTION_TYPES.FX_CONVERSION,
};

const TYPE_ICONS: Record<string, React.ElementType> = {
  INCOME: ArrowDownCircle,
  EXPENSE: ArrowUpCircle,
  TRANSFER: ArrowLeftRight,
  FX_CONVERSION: Coins,
};

const STATUS_VARIANT: Record<
  RecurringStatus,
  "success" | "warning" | "muted"
> = {
  ACTIVE: "success",
  PAUSED: "warning",
  ENDED: "muted",
};

export function RecurrencesManager({
  entityId,
  baseCurrency,
  canWrite,
  rules,
  accounts,
  categories,
  contacts,
  costCenters,
  projects,
}: {
  entityId: string;
  baseCurrency: string;
  canWrite: boolean;
  rules: RecurringRuleRow[];
  accounts: AccountOption[];
  categories: (Option & { kind: string })[];
  contacts: Option[];
  costCenters: Option[];
  projects: Option[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<RecurringRuleRow | null>(null);

  function openNew() {
    setEditing(null);
    setOpen(true);
  }
  function openEdit(rule: RecurringRuleRow) {
    setEditing(rule);
    setOpen(true);
  }

  const active = rules.filter((r) => r.status !== "ENDED");
  const ended = rules.filter((r) => r.status === "ENDED");

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> Nova recorrência
          </Button>
        </div>
      )}

      {rules.length === 0 ? (
        <EmptyState
          icon={<Repeat className="h-10 w-10" />}
          title="Nenhuma recorrência cadastrada"
          description="Cadastre suas contas fixas: aluguel, internet, energia, assinaturas, impostos, pró-labore."
          action={
            canWrite ? (
              <Button onClick={openNew}>
                <Plus className="h-4 w-4" /> Nova recorrência
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {active.map((rule) => (
            <RecurrenceCard
              key={rule.id}
              rule={rule}
              baseCurrency={baseCurrency}
              canWrite={canWrite}
              onEdit={() => openEdit(rule)}
              onChanged={() => router.refresh()}
            />
          ))}
        </div>
      )}

      {ended.length > 0 && (
        <div>
          <p className="mb-2 mt-4 text-sm font-medium text-muted-foreground">
            Encerradas
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {ended.map((rule) => (
              <RecurrenceCard
                key={rule.id}
                rule={rule}
                baseCurrency={baseCurrency}
                canWrite={canWrite}
                onEdit={() => openEdit(rule)}
                onChanged={() => router.refresh()}
              />
            ))}
          </div>
        </div>
      )}

      {open && (
        <RecurrenceFormModal
          entityId={entityId}
          baseCurrency={baseCurrency}
          rule={editing}
          accounts={accounts}
          categories={categories}
          contacts={contacts}
          costCenters={costCenters}
          projects={projects}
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

function RecurrenceCard({
  rule,
  baseCurrency,
  canWrite,
  onEdit,
  onChanged,
}: {
  rule: RecurringRuleRow;
  baseCurrency: string;
  canWrite: boolean;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const Icon = TYPE_ICONS[rule.type] ?? Repeat;
  const variant = STATUS_VARIANT[rule.status as RecurringStatus] ?? "muted";
  const isEnded = rule.status === "ENDED";
  const isPaused = rule.status === "PAUSED";

  async function togglePause() {
    setBusy(true);
    try {
      await apiPost(`/api/recurrences/${rule.id}/pause`);
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  async function end() {
    if (
      !confirm(
        `Encerrar a recorrência "${rule.description}"? O histórico será preservado e os lançamentos futuros previstos serão removidos.`,
      )
    )
      return;
    setBusy(true);
    try {
      await apiDelete(`/api/recurrences/${rule.id}`);
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card className={cn(isEnded && "opacity-60")}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <div>
              <p className="font-medium leading-tight">{rule.description}</p>
              <p className="text-xs text-muted-foreground">
                {RECURRING_TYPES[rule.type] ?? rule.type} ·{" "}
                {describeFrequency(rule.frequency as Frequency, rule.interval)}
              </p>
            </div>
          </div>
          <Badge variant={variant}>
            {RECURRING_STATUSES[rule.status as RecurringStatus] ?? rule.status}
          </Badge>
        </div>

        <div className="mt-3">
          <p className="text-xl font-bold tabular-nums">
            {rule.amount === null
              ? "Valor variável"
              : formatCurrency(rule.amount, rule.currency)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {AMOUNT_TYPES[rule.amountType as keyof typeof AMOUNT_TYPES] ??
              rule.amountType}
            {rule.currency !== baseCurrency ? ` · ${rule.currency}` : ""}
            {rule.dueDay ? ` · vence dia ${rule.dueDay}` : ""}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Próxima ocorrência:{" "}
            <span className="font-medium text-foreground">
              {rule.nextOccurrence ? formatDate(rule.nextOccurrence) : "—"}
            </span>
          </p>
        </div>

        {canWrite && (
          <div className="mt-3 flex flex-wrap gap-1 border-t pt-3">
            <Button variant="ghost" size="sm" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" /> Editar
            </Button>
            {!isEnded && (
              <Button
                variant="ghost"
                size="sm"
                onClick={togglePause}
                disabled={busy}
              >
                {busy ? (
                  <Spinner />
                ) : isPaused ? (
                  <Play className="h-3.5 w-3.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}{" "}
                {isPaused ? "Ativar" : "Pausar"}
              </Button>
            )}
            {!isEnded && (
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={end}
                disabled={busy}
              >
                <Square className="h-3.5 w-3.5" /> Encerrar
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function RecurrenceFormModal({
  entityId,
  baseCurrency,
  rule,
  accounts,
  categories,
  contacts,
  costCenters,
  projects,
  onClose,
  onSaved,
}: {
  entityId: string;
  baseCurrency: string;
  rule: RecurringRuleRow | null;
  accounts: AccountOption[];
  categories: (Option & { kind: string })[];
  contacts: Option[];
  costCenters: Option[];
  projects: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [type, setType] = React.useState(rule?.type ?? "EXPENSE");
  const [currency, setCurrency] = React.useState(rule?.currency ?? baseCurrency);
  const [frequency, setFrequency] = React.useState<string>(
    rule?.frequency ?? "MONTHLY",
  );
  // Escopo da edição: esta (one) / próximas (future) / toda a série (all).
  const [scope, setScope] = React.useState<"one" | "future" | "all">("future");

  const showDest = DEST_TYPES.includes(type);
  const MONTHLY_FAMILY = [
    "MONTHLY",
    "BIMONTHLY",
    "QUARTERLY",
    "SEMIANNUAL",
    "ANNUAL",
  ];
  const showDueDay = MONTHLY_FAMILY.includes(frequency);
  const showInterval = frequency === "CUSTOM" || frequency === "DAILY";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;

    // Normaliza campos opcionais vazios para null.
    for (const k of [
      "amount",
      "sourceAccountId",
      "destAccountId",
      "categoryId",
      "costCenterId",
      "projectId",
      "contactId",
      "endDate",
      "dueDay",
      "installmentsCount",
      "reminderDaysBefore",
      "notes",
    ]) {
      if (body[k] === "") body[k] = null;
    }
    // Limpa destino quando o tipo não usa.
    if (!showDest) body.destAccountId = null;

    if (rule) body.scope = scope;

    try {
      if (rule) {
        await apiPatch(`/api/recurrences/${rule.id}`, body);
      } else {
        await apiPost("/api/recurrences", body);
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
      title={rule ? "Editar recorrência" : "Nova recorrência"}
      description="Configure a conta fixa / lançamento recorrente."
      className="max-w-2xl"
    >
      <form id="recurrence-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Descrição" required>
          <Input
            name="description"
            defaultValue={rule?.description}
            required
            placeholder="Ex.: Aluguel, Internet, Energia, Netflix, IPTU, Pró-labore"
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Tipo" required>
            <Select
              name="type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {optionsFromMap(RECURRING_TYPES)}
            </Select>
          </Field>
          <Field label="Tipo de valor" required>
            <Select name="amountType" defaultValue={rule?.amountType ?? "FIXED"}>
              {optionsFromMap(AMOUNT_TYPES)}
            </Select>
          </Field>
          <Field label="Moeda" required>
            <Select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCY_CATALOG.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="Valor"
          hint="Deixe em branco para valores variáveis (a confirmar a cada ocorrência)."
        >
          <MoneyInput
            name="amount"
            currency={currency}
            defaultValue={rule?.amount ?? ""}
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={showDest ? "Conta de origem" : "Conta"}>
            <Select name="sourceAccountId" defaultValue={rule?.sourceAccountId ?? ""}>
              <option value="">— Selecionar —</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </Select>
          </Field>
          {showDest && (
            <Field label="Conta de destino">
              <Select name="destAccountId" defaultValue={rule?.destAccountId ?? ""}>
                <option value="">— Selecionar —</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Categoria">
            <Select name="categoryId" defaultValue={rule?.categoryId ?? ""}>
              <option value="">— Selecionar —</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Contato">
            <Select name="contactId" defaultValue={rule?.contactId ?? ""}>
              <option value="">— Selecionar —</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Centro de custo">
            <Select name="costCenterId" defaultValue={rule?.costCenterId ?? ""}>
              <option value="">— Selecionar —</option>
              {costCenters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Projeto">
            <Select name="projectId" defaultValue={rule?.projectId ?? ""}>
              <option value="">— Selecionar —</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="rounded-lg border bg-muted/30 p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Frequência" required>
              <Select
                name="frequency"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
              >
                {optionsFromMap(FREQUENCIES)}
              </Select>
            </Field>
            <Field
              label="Intervalo"
              hint={showInterval ? "A cada N períodos" : undefined}
            >
              <Input
                name="interval"
                type="number"
                min={1}
                defaultValue={rule?.interval ?? 1}
              />
            </Field>
            {showDueDay && (
              <Field label="Dia do vencimento" hint="1–31">
                <Input
                  name="dueDay"
                  type="number"
                  min={1}
                  max={31}
                  defaultValue={rule?.dueDay ?? ""}
                />
              </Field>
            )}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Início" required>
              <Input
                name="startDate"
                type="date"
                required
                defaultValue={
                  rule?.startDate
                    ? toDateInput(rule.startDate)
                    : toDateInput(new Date())
                }
              />
            </Field>
            <Field label="Término" hint="Opcional">
              <Input
                name="endDate"
                type="date"
                defaultValue={rule?.endDate ? toDateInput(rule.endDate) : ""}
              />
            </Field>
            <Field label="Nº de ocorrências" hint="Opcional (finito)">
              <Input
                name="installmentsCount"
                type="number"
                min={1}
                defaultValue={rule?.installmentsCount ?? ""}
              />
            </Field>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Regra de fim de semana">
              <Select
                name="weekendRule"
                defaultValue={rule?.weekendRule ?? "NONE"}
              >
                {optionsFromMap(WEEKEND_RULES)}
              </Select>
            </Field>
            <Field label="Lembrar (dias antes)" hint="Opcional">
              <Input
                name="reminderDaysBefore"
                type="number"
                min={0}
                defaultValue={rule?.reminderDaysBefore ?? ""}
              />
            </Field>
          </div>
        </div>

        <Field label="Observações">
          <Textarea name="notes" defaultValue={rule?.notes ?? ""} rows={2} />
        </Field>

        {rule && (
          <Field
            label="Aplicar alteração a"
            hint="Define como os lançamentos previstos serão atualizados."
          >
            <Select
              value={scope}
              onChange={(e) =>
                setScope(e.target.value as "one" | "future" | "all")
              }
            >
              <option value="one">Apenas esta (não regenerar)</option>
              <option value="future">Esta e as próximas</option>
              <option value="all">Toda a série</option>
            </Select>
          </Field>
        )}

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
        <Button type="submit" form="recurrence-form" disabled={loading}>
          {loading && <Spinner />} {rule ? "Salvar" : "Criar recorrência"}
        </Button>
      </div>
    </Modal>
  );
}
