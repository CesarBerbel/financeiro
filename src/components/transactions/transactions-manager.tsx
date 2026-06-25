"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Plus, Pencil, Trash2, CheckCircle2, Search, Filter, Receipt,
  ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Paperclip,
} from "lucide-react";
import {
  Button, Card, CardContent, Modal, Input, MoneyInput, Textarea, Select, Field, Badge,
  StatusBadge, Spinner, EmptyState, optionsFromMap,
  Table, THead, TBody, TR, TH, TD,
} from "@/components/ui";
import { TransactionWizard } from "./transaction-wizard";
import { apiGet, apiPost, apiPatch, apiDelete } from "@/lib/client";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  TRANSACTION_TYPES, TRANSACTION_STATUSES, TRANSFER_KINDS, CURRENCY_CATALOG,
  TRANSFER_LIKE_TYPES, INFLOW_TYPES, OUTFLOW_TYPES,
  type TransactionType, label,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
//  Tipos (versão serializada: Decimal->number, Date->string ISO)
// ---------------------------------------------------------------------------

interface AccountLite {
  id: string;
  name: string;
  currency: string;
  ownership: string;
  status: string;
}
interface NamedLite {
  id: string;
  name: string;
}
interface CategoryLite extends NamedLite {
  kind: string;
}
interface TagLite extends NamedLite {
  color: string;
}

export interface TransactionRow {
  id: string;
  type: string;
  description: string;
  status: string;
  transferKind: string | null;
  sourceAccountId: string | null;
  destAccountId: string | null;
  categoryId: string | null;
  costCenterId: string | null;
  projectId: string | null;
  contactId: string | null;
  competenceDate: string;
  dueDate: string | null;
  paymentDate: string | null;
  originalAmount: number;
  originalCurrency: string;
  destAmount: number | null;
  destCurrency: string | null;
  exchangeRate: number | null;
  convertedAmount: number;
  convertedCurrency: string;
  plannedAmount: number | null;
  fees: number;
  taxes: number;
  spread: number;
  notes: string | null;
  sourceAccount: AccountLite | null;
  destAccount: AccountLite | null;
  category: CategoryLite | null;
  contact: NamedLite | null;
  tags: TagLite[];
}

interface ManagerProps {
  entityId: string;
  baseCurrency: string;
  canWrite: boolean;
  initialTransactions: TransactionRow[];
  accounts: AccountLite[];
  categories: CategoryLite[];
  contacts: NamedLite[];
  projects: NamedLite[];
  costCenters: NamedLite[];
  tags: TagLite[];
  initialFrom: string;
  initialTo: string;
}

// PF↔PJ que mostram o seletor de "tipo de transferência".
const TRANSFER_KIND_TYPES: TransactionType[] = [
  "CAPITAL_CONTRIBUTION", "PARTNER_WITHDRAWAL", "PROFIT_DISTRIBUTION",
  "PRO_LABORE", "INTERCOMPANY_LOAN",
];

function showsSource(type: string): boolean {
  return OUTFLOW_TYPES.includes(type as TransactionType) ||
    TRANSFER_LIKE_TYPES.includes(type as TransactionType) ||
    type === "BALANCE_ADJUSTMENT";
}
function showsDest(type: string): boolean {
  return INFLOW_TYPES.includes(type as TransactionType) ||
    TRANSFER_LIKE_TYPES.includes(type as TransactionType) ||
    type === "BALANCE_ADJUSTMENT";
}
function isTransferLike(type: string): boolean {
  return TRANSFER_LIKE_TYPES.includes(type as TransactionType);
}
function signFor(type: string): "in" | "out" | "neutral" {
  if (INFLOW_TYPES.includes(type as TransactionType)) return "in";
  if (OUTFLOW_TYPES.includes(type as TransactionType)) return "out";
  return "neutral";
}

// ---------------------------------------------------------------------------
//  Manager principal
// ---------------------------------------------------------------------------

export function TransactionsManager(props: ManagerProps) {
  const {
    entityId, baseCurrency, canWrite, initialTransactions,
    accounts, categories, contacts, projects, costCenters, tags,
    initialFrom, initialTo,
  } = props;

  const router = useRouter();
  const [rows, setRows] = React.useState<TransactionRow[]>(initialTransactions);
  const [loading, setLoading] = React.useState(false);

  // Filtros
  const [fStatus, setFStatus] = React.useState("");
  const [fType, setFType] = React.useState("");
  const [fAccount, setFAccount] = React.useState("");
  const [fCategory, setFCategory] = React.useState("");
  const [fFrom, setFFrom] = React.useState(initialFrom);
  const [fTo, setFTo] = React.useState(initialTo);
  const [fQuery, setFQuery] = React.useState("");

  // Modais
  const [formOpen, setFormOpen] = React.useState(false);
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TransactionRow | null>(null);
  const [confirming, setConfirming] = React.useState<TransactionRow | null>(null);

  const accountName = React.useCallback(
    (id: string | null) => accounts.find((a) => a.id === id)?.name ?? null,
    [accounts],
  );

  const reload = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ entityId });
      if (fStatus) params.set("status", fStatus);
      if (fType) params.set("type", fType);
      if (fAccount) params.set("accountId", fAccount);
      if (fCategory) params.set("categoryId", fCategory);
      if (fFrom) params.set("from", fFrom);
      if (fTo) params.set("to", fTo);
      if (fQuery.trim()) params.set("q", fQuery.trim());
      const data = await apiGet<TransactionRow[]>(`/api/transactions?${params.toString()}`);
      setRows(data);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [entityId, fStatus, fType, fAccount, fCategory, fFrom, fTo, fQuery]);

  function clearFilters() {
    setFStatus("");
    setFType("");
    setFAccount("");
    setFCategory("");
    setFQuery("");
  }

  function openNew() {
    setWizardOpen(true);
  }
  function openEdit(tx: TransactionRow) {
    setEditing(tx);
    setFormOpen(true);
  }

  async function onSaved() {
    setFormOpen(false);
    setConfirming(null);
    await reload();
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {/* Barra de filtros */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Buscar" className="min-w-[200px] flex-1">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-8"
                  placeholder="Descrição..."
                  value={fQuery}
                  onChange={(e) => setFQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && reload()}
                />
              </div>
            </Field>
            <Field label="Status" className="w-40">
              <Select value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="">Todos</option>
                {optionsFromMap(TRANSACTION_STATUSES)}
              </Select>
            </Field>
            <Field label="Tipo" className="w-44">
              <Select value={fType} onChange={(e) => setFType(e.target.value)}>
                <option value="">Todos</option>
                {optionsFromMap(TRANSACTION_TYPES)}
              </Select>
            </Field>
            <Field label="Conta" className="w-44">
              <Select value={fAccount} onChange={(e) => setFAccount(e.target.value)}>
                <option value="">Todas</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Categoria" className="w-44">
              <Select value={fCategory} onChange={(e) => setFCategory(e.target.value)}>
                <option value="">Todas</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="De" className="w-36">
              <Input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
            </Field>
            <Field label="Até" className="w-36">
              <Input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} />
            </Field>
            <div className="flex gap-2">
              <Button variant="outline" onClick={reload} disabled={loading}>
                {loading ? <Spinner /> : <Filter className="h-4 w-4" />} Filtrar
              </Button>
              <Button variant="ghost" onClick={() => { clearFilters(); }}>
                Limpar
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> Novo lançamento
          </Button>
        </div>
      )}

      {/* Tabela */}
      {rows.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-10 w-10" />}
          title="Nenhum lançamento encontrado"
          description="Ajuste os filtros ou registre um novo lançamento."
          action={canWrite ? <Button onClick={openNew}><Plus className="h-4 w-4" /> Novo lançamento</Button> : undefined}
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <THead>
                <TR>
                  <TH>Competência</TH>
                  <TH>Descrição</TH>
                  <TH>Categoria</TH>
                  <TH>Conta(s)</TH>
                  <TH className="text-right">Valor</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Ações</TH>
                </TR>
              </THead>
              <TBody>
                {rows.map((tx) => (
                  <TxRow
                    key={tx.id}
                    tx={tx}
                    canWrite={canWrite}
                    accountName={accountName}
                    onEdit={() => openEdit(tx)}
                    onConfirm={() => setConfirming(tx)}
                    onChanged={onSaved}
                  />
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {wizardOpen && (
        <TransactionWizard
          entityId={entityId}
          baseCurrency={baseCurrency}
          accounts={accounts}
          categories={categories}
          contacts={contacts}
          projects={projects}
          costCenters={costCenters}
          tags={tags}
          onClose={() => setWizardOpen(false)}
          onSaved={() => { setWizardOpen(false); void onSaved(); }}
        />
      )}

      {formOpen && (
        <TransactionFormModal
          entityId={entityId}
          baseCurrency={baseCurrency}
          tx={editing}
          accounts={accounts}
          categories={categories}
          contacts={contacts}
          projects={projects}
          costCenters={costCenters}
          tags={tags}
          onClose={() => setFormOpen(false)}
          onSaved={onSaved}
        />
      )}

      {confirming && (
        <ConfirmPaymentModal
          tx={confirming}
          accounts={accounts}
          onClose={() => setConfirming(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
//  Linha da tabela
// ---------------------------------------------------------------------------

function TxRow({
  tx, canWrite, accountName, onEdit, onConfirm, onChanged,
}: {
  tx: TransactionRow;
  canWrite: boolean;
  accountName: (id: string | null) => string | null;
  onEdit: () => void;
  onConfirm: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const sign = signFor(tx.type);
  const transfer = isTransferLike(tx.type);

  const valueClass =
    sign === "in" ? "text-success" : sign === "out" ? "text-destructive" : "text-foreground";
  const prefix = sign === "in" ? "+" : sign === "out" ? "-" : "";

  const src = accountName(tx.sourceAccountId);
  const dst = accountName(tx.destAccountId);

  async function remove() {
    const realized = tx.status === "CONFIRMED" || tx.status === "RECONCILED";
    const msg = realized
      ? `Cancelar o lançamento "${tx.description}"? (será preservado no histórico)`
      : `Excluir o lançamento "${tx.description}"?`;
    if (!confirm(msg)) return;
    setBusy(true);
    try {
      await apiDelete(`/api/transactions/${tx.id}`);
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  const canConfirm = canWrite && (tx.status === "PLANNED" || tx.status === "OVERDUE");

  return (
    <TR className={cn(tx.status === "CANCELED" && "opacity-50")}>
      <TD className="whitespace-nowrap text-muted-foreground">{formatDate(tx.competenceDate)}</TD>
      <TD>
        <div className="flex flex-col">
          <span className="font-medium">{tx.description}</span>
          <span className="text-xs text-muted-foreground">
            {label(TRANSACTION_TYPES, tx.type)}
            {tx.transferKind ? ` · ${label(TRANSFER_KINDS, tx.transferKind)}` : ""}
            {tx.contact ? ` · ${tx.contact.name}` : ""}
          </span>
          {tx.tags.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {tx.tags.map((t) => (
                <Badge key={t.id} variant="outline">{t.name}</Badge>
              ))}
            </div>
          )}
        </div>
      </TD>
      <TD className="text-muted-foreground">{tx.category?.name ?? "—"}</TD>
      <TD className="text-xs text-muted-foreground">
        {transfer ? (
          <span className="inline-flex items-center gap-1">
            {src ?? "—"} <ArrowLeftRight className="h-3 w-3" /> {dst ?? "—"}
          </span>
        ) : sign === "in" ? (
          <span className="inline-flex items-center gap-1">
            <ArrowDownLeft className="h-3 w-3 text-success" /> {dst ?? "—"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1">
            <ArrowUpRight className="h-3 w-3 text-destructive" /> {src ?? "—"}
          </span>
        )}
      </TD>
      <TD className="text-right">
        <div className="flex flex-col items-end">
          <span className={cn("font-semibold tabular-nums", valueClass)}>
            {prefix}{formatCurrency(tx.originalAmount, tx.originalCurrency)}
          </span>
          {transfer && tx.destAmount != null && tx.destCurrency && tx.destCurrency !== tx.originalCurrency && (
            <span className="text-xs text-muted-foreground">
              → {formatCurrency(tx.destAmount, tx.destCurrency)}
            </span>
          )}
          {tx.plannedAmount != null && (
            <span className="text-xs text-muted-foreground">
              previsto {formatCurrency(tx.plannedAmount, tx.originalCurrency)}
            </span>
          )}
        </div>
      </TD>
      <TD><StatusBadge status={tx.status} /></TD>
      <TD className="text-right">
        {canWrite ? (
          <div className="flex justify-end gap-1">
            {canConfirm && (
              <Button variant="ghost" size="sm" className="text-success" onClick={onConfirm} title="Confirmar pagamento">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onEdit} title="Editar">
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="sm" className="text-destructive" onClick={remove} disabled={busy} title="Excluir/cancelar">
              {busy ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </TD>
    </TR>
  );
}

// ---------------------------------------------------------------------------
//  Modal de confirmação de pagamento
// ---------------------------------------------------------------------------

function ConfirmPaymentModal({
  tx, accounts, onClose, onSaved,
}: {
  tx: TransactionRow;
  accounts: AccountLite[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  const inflow = INFLOW_TYPES.includes(tx.type as TransactionType);
  const needsAccount = inflow ? !tx.destAccountId : !tx.sourceAccountId;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {
      paymentDate: String(form.get("paymentDate") ?? ""),
    };
    const actual = String(form.get("actualAmount") ?? "").trim();
    if (actual) body.actualAmount = actual;
    const acc = String(form.get("accountId") ?? "").trim();
    if (acc) body.accountId = acc;

    try {
      await apiPost(`/api/transactions/${tx.id}/confirm`, body);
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
      title="Confirmar pagamento"
      description={tx.description}
      footer={
        <>
          <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="confirm-form" disabled={loading} variant="success">
            {loading && <Spinner />} Confirmar
          </Button>
        </>
      }
    >
      <form id="confirm-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Data do pagamento" required>
          <Input name="paymentDate" type="date" defaultValue={tx.paymentDate?.slice(0, 10) ?? today} required />
        </Field>
        <Field label="Valor realizado" hint={`Previsto: ${formatCurrency(tx.originalAmount, tx.originalCurrency)}. Deixe em branco para manter.`}>
          <MoneyInput name="actualAmount" currency={tx.originalCurrency} />
        </Field>
        {needsAccount && (
          <Field label={inflow ? "Conta de destino" : "Conta de origem"} hint="Lançamento ainda sem conta — selecione para registrar o saldo.">
            <Select name="accountId" defaultValue="">
              <option value="">Selecione...</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
              ))}
            </Select>
          </Field>
        )}
        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
//  Modal de criação/edição
// ---------------------------------------------------------------------------

function TransactionFormModal({
  entityId, baseCurrency, tx, accounts, categories, contacts, projects, costCenters, tags, onClose, onSaved,
}: {
  entityId: string;
  baseCurrency: string;
  tx: TransactionRow | null;
  accounts: AccountLite[];
  categories: CategoryLite[];
  contacts: NamedLite[];
  projects: NamedLite[];
  costCenters: NamedLite[];
  tags: TagLite[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);

  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [type, setType] = React.useState<string>(tx?.type ?? "EXPENSE");
  const [sourceAccountId, setSourceAccountId] = React.useState(tx?.sourceAccountId ?? "");
  const [destAccountId, setDestAccountId] = React.useState(tx?.destAccountId ?? "");
  const [originalCurrency, setOriginalCurrency] = React.useState(tx?.originalCurrency ?? baseCurrency);
  const [destCurrency, setDestCurrency] = React.useState(tx?.destCurrency ?? "");
  const [originalAmount, setOriginalAmount] = React.useState(tx ? String(tx.originalAmount) : "");
  const [destAmount, setDestAmount] = React.useState(tx?.destAmount != null ? String(tx.destAmount) : "");
  const [exchangeRate, setExchangeRate] = React.useState(tx?.exchangeRate != null ? String(tx.exchangeRate) : "");
  const [selectedTags, setSelectedTags] = React.useState<string[]>(tx?.tags.map((t) => t.id) ?? []);

  const transfer = isTransferLike(type);
  const withSource = showsSource(type);
  const withDest = showsDest(type);
  const withTransferKind = TRANSFER_KIND_TYPES.includes(type as TransactionType);

  // Moeda efetiva de destino: explícita > conta destino > origem.
  const destAcc = accounts.find((a) => a.id === destAccountId) ?? null;
  const effectiveDestCurrency = destCurrency || destAcc?.currency || originalCurrency;
  const crossCurrency = transfer && effectiveDestCurrency !== originalCurrency;
  // Alerta: conversão entre moedas sem taxa informada.
  const missingRate = crossCurrency && !exchangeRate.trim() && !destAmount.trim();

  function toggleTag(id: string) {
    setSelectedTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);

    const body: Record<string, unknown> = {
      entityId,
      type,
      description: String(form.get("description") ?? ""),
      status: String(form.get("status") ?? "CONFIRMED"),
      competenceDate: String(form.get("competenceDate") ?? ""),
      dueDate: emptyToNull(form.get("dueDate")),
      paymentDate: emptyToNull(form.get("paymentDate")),
      originalAmount: String(form.get("originalAmount") ?? ""),
      originalCurrency,
      fees: String(form.get("fees") ?? "0") || "0",
      taxes: String(form.get("taxes") ?? "0") || "0",
      spread: String(form.get("spread") ?? "0") || "0",
      categoryId: emptyToNull(form.get("categoryId")),
      costCenterId: emptyToNull(form.get("costCenterId")),
      projectId: emptyToNull(form.get("projectId")),
      contactId: emptyToNull(form.get("contactId")),
      notes: emptyToNull(form.get("notes")),
      sourceAccountId: withSource ? (sourceAccountId || null) : null,
      destAccountId: withDest ? (destAccountId || null) : null,
      transferKind: withTransferKind ? emptyToNull(form.get("transferKind")) : null,
      tagIds: selectedTags,
    };

    if (transfer) {
      body.destCurrency = effectiveDestCurrency || null;
      body.destAmount = destAmount.trim() || null;
      body.exchangeRate = exchangeRate.trim() || null;
    }

    try {
      if (tx) {
        await apiPatch(`/api/transactions/${tx.id}`, body);
      } else {
        await apiPost("/api/transactions", body);
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  // categorias relevantes ao tipo (não bloqueia, apenas ordena visualmente)
  const relevantCategories = categories;

  return (
    <Modal
      open
      onClose={onClose}
      title={tx ? "Editar lançamento" : "Novo lançamento"}
      description="Preencha os dados do lançamento financeiro."
      className="max-w-2xl"
      footer={
        <>
          <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="tx-form" disabled={loading}>
            {loading && <Spinner />} {tx ? "Salvar" : "Criar lançamento"}
          </Button>
        </>
      }
    >
      <form id="tx-form" onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Tipo" required>
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              {optionsFromMap(TRANSACTION_TYPES)}
            </Select>
          </Field>
          <Field label="Status" required>
            <Select name="status" defaultValue={tx?.status ?? "CONFIRMED"}>
              {optionsFromMap(TRANSACTION_STATUSES)}
            </Select>
          </Field>
        </div>

        <Field label="Descrição" required>
          <Input name="description" defaultValue={tx?.description} required placeholder="Ex.: Aluguel, Salário, Compra mercado" />
        </Field>

        {withTransferKind && (
          <Field label="Tipo de transferência PF↔PJ">
            <Select name="transferKind" defaultValue={tx?.transferKind ?? ""}>
              <option value="">—</option>
              {optionsFromMap(TRANSFER_KINDS)}
            </Select>
          </Field>
        )}

        {/* Contas */}
        <div className={cn("grid grid-cols-1 gap-3", withSource && withDest && "sm:grid-cols-2")}>
          {withSource && (
            <Field label="Conta de origem" hint="De onde o dinheiro sai">
              <Select value={sourceAccountId} onChange={(e) => {
                setSourceAccountId(e.target.value);
                const acc = accounts.find((a) => a.id === e.target.value);
                if (acc && !tx) setOriginalCurrency(acc.currency);
              }}>
                <option value="">Selecione...</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency}) · {a.ownership}</option>
                ))}
              </Select>
            </Field>
          )}
          {withDest && (
            <Field label="Conta de destino" hint="Para onde o dinheiro vai">
              <Select value={destAccountId} onChange={(e) => {
                setDestAccountId(e.target.value);
                const acc = accounts.find((a) => a.id === e.target.value);
                if (acc) setDestCurrency(acc.currency);
                if (acc && !tx && !withSource) setOriginalCurrency(acc.currency);
              }}>
                <option value="">Selecione...</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency}) · {a.ownership}</option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        {/* Valor + moeda */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={transfer ? "Valor de saída (origem)" : "Valor"} required>
            <MoneyInput
              name="originalAmount"
              currency={originalCurrency}
              value={originalAmount}
              onValueChange={setOriginalAmount}
              required
            />
          </Field>
          <Field label="Moeda" required>
            <Select value={originalCurrency} onChange={(e) => setOriginalCurrency(e.target.value)}>
              {CURRENCY_CATALOG.map((c) => (
                <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
              ))}
            </Select>
          </Field>
        </div>

        {/* Conversão entre moedas (transferências/FX) */}
        {transfer && (
          <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
            <Field label="Valor de destino">
              <MoneyInput
                currency={effectiveDestCurrency}
                value={destAmount}
                onValueChange={setDestAmount}
                placeholder="igual à origem"
              />
            </Field>
            <Field label="Moeda destino">
              <Select value={effectiveDestCurrency} onChange={(e) => setDestCurrency(e.target.value)}>
                {CURRENCY_CATALOG.map((c) => (
                  <option key={c.code} value={c.code}>{c.code}</option>
                ))}
              </Select>
            </Field>
            <Field label="Taxa de câmbio">
              <Input
                type="number"
                step="any"
                value={exchangeRate}
                onChange={(e) => setExchangeRate(e.target.value)}
                placeholder="origem→destino"
              />
            </Field>
            <Field label="Spread / IOF" className="sm:col-span-3">
              <MoneyInput name="spread" currency={originalCurrency} defaultValue={tx?.spread ?? 0} />
            </Field>
            {missingRate && (
              <p className="sm:col-span-3 rounded-md bg-warning/15 px-3 py-2 text-xs text-warning">
                Conversão entre moedas distintas sem taxa de câmbio informada. O sistema tentará a taxa cadastrada; informe a taxa ou o valor de destino para garantir a precisão.
              </p>
            )}
          </div>
        )}

        {/* Datas */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Competência" required>
            <Input name="competenceDate" type="date" defaultValue={tx?.competenceDate?.slice(0, 10) ?? today} required />
          </Field>
          <Field label="Vencimento">
            <Input name="dueDate" type="date" defaultValue={tx?.dueDate?.slice(0, 10) ?? ""} />
          </Field>
          <Field label="Pagamento">
            <Input name="paymentDate" type="date" defaultValue={tx?.paymentDate?.slice(0, 10) ?? ""} />
          </Field>
        </div>

        {/* Taxas/impostos */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Tarifas">
            <MoneyInput name="fees" currency={originalCurrency} defaultValue={tx?.fees ?? 0} />
          </Field>
          <Field label="Impostos">
            <MoneyInput name="taxes" currency={originalCurrency} defaultValue={tx?.taxes ?? 0} />
          </Field>
        </div>

        {/* Classificação */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Categoria">
            <Select name="categoryId" defaultValue={tx?.categoryId ?? ""}>
              <option value="">—</option>
              {relevantCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Contato">
            <Select name="contactId" defaultValue={tx?.contactId ?? ""}>
              <option value="">—</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Centro de custo">
            <Select name="costCenterId" defaultValue={tx?.costCenterId ?? ""}>
              <option value="">—</option>
              {costCenters.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Projeto">
            <Select name="projectId" defaultValue={tx?.projectId ?? ""}>
              <option value="">—</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </Field>
        </div>

        {/* Tags */}
        {tags.length > 0 && (
          <Field label="Tags">
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => {
                const active = selectedTags.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTag(t.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                      active
                        ? "border-primary/30 bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:bg-accent",
                    )}
                  >
                    {t.name}
                  </button>
                );
              })}
            </div>
          </Field>
        )}

        <Field label="Observações">
          <Textarea name="notes" defaultValue={tx?.notes ?? ""} rows={2} />
        </Field>

        {/* Anexos (apenas quando o lançamento já existe) */}
        {tx && (
          <AttachmentsPanel entityId={entityId} transactionId={tx.id} />
        )}

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
//  Painel de anexos (upload multipart nativo + lista + exclusão)
// ---------------------------------------------------------------------------

interface AttachmentRow {
  id: string;
  originalName: string;
  url: string;
  size: number;
  mimeType: string;
}

function AttachmentsPanel({ entityId, transactionId }: { entityId: string; transactionId: string }) {
  const [items, setItems] = React.useState<AttachmentRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<AttachmentRow[]>(`/api/attachments?transactionId=${transactionId}`);
      setItems(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [transactionId]);

  React.useEffect(() => { void load(); }, [load]);

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("entityId", entityId);
      fd.append("transactionId", transactionId);
      fd.append("file", file);
      const res = await fetch("/api/attachments", { method: "POST", body: fd });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? `Erro ${res.status}`);
      if (inputRef.current) inputRef.current.value = "";
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Remover este anexo?")) return;
    try {
      await apiDelete(`/api/attachments/${id}`);
      await load();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Paperclip className="h-4 w-4" /> Anexos
        </span>
        <div>
          <input ref={inputRef} type="file" className="hidden" onChange={onFileChange} />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? <Spinner /> : <Plus className="h-3.5 w-3.5" />} Enviar arquivo
          </Button>
        </div>
      </div>

      {loading ? (
        <p className="text-xs text-muted-foreground"><Spinner className="inline" /> Carregando...</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhum anexo.</p>
      ) : (
        <ul className="space-y-1">
          {items.map((a) => (
            <li key={a.id} className="flex items-center justify-between rounded-md bg-card px-2.5 py-1.5 text-sm">
              <a href={a.url} target="_blank" rel="noreferrer" className="truncate text-primary hover:underline">
                {a.originalName}
              </a>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{formatBytes(a.size)}</span>
                <button type="button" onClick={() => remove(a.id)} className="text-destructive hover:opacity-70" title="Remover">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
//  Helpers
// ---------------------------------------------------------------------------

function emptyToNull(v: FormDataEntryValue | null): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? null : s;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
