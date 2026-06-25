"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Repeat, Check, MoreHorizontal,
} from "lucide-react";
import {
  Modal, Button, Input, MoneyInput, Select, Textarea, Field, Stepper, Spinner,
  optionsFromMap,
} from "@/components/ui";
import { apiPost } from "@/lib/client";
import { formatCurrency } from "@/lib/format";
import {
  TRANSACTION_TYPES, TRANSACTION_STATUSES, TRANSFER_KINDS, CURRENCY_CATALOG,
  TRANSFER_LIKE_TYPES, INFLOW_TYPES, OUTFLOW_TYPES, label,
  type TransactionType,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

interface AccountLite { id: string; name: string; currency: string; ownership: string; status: string }
interface NamedLite { id: string; name: string }
interface CategoryLite extends NamedLite { kind: string }
interface TagLite extends NamedLite { color: string }

const TRANSFER_KIND_TYPES: TransactionType[] = [
  "CAPITAL_CONTRIBUTION", "PARTNER_WITHDRAWAL", "PROFIT_DISTRIBUTION", "PRO_LABORE", "INTERCOMPANY_LOAN",
];
const showsSource = (t: string) =>
  OUTFLOW_TYPES.includes(t as TransactionType) || TRANSFER_LIKE_TYPES.includes(t as TransactionType) || t === "BALANCE_ADJUSTMENT";
const showsDest = (t: string) =>
  INFLOW_TYPES.includes(t as TransactionType) || TRANSFER_LIKE_TYPES.includes(t as TransactionType) || t === "BALANCE_ADJUSTMENT";
const isTransferLike = (t: string) => TRANSFER_LIKE_TYPES.includes(t as TransactionType);

const QUICK: { type: TransactionType; icon: React.ElementType; hint: string }[] = [
  { type: "INCOME", icon: ArrowDownLeft, hint: "Dinheiro entrando" },
  { type: "EXPENSE", icon: ArrowUpRight, hint: "Dinheiro saindo" },
  { type: "TRANSFER", icon: ArrowLeftRight, hint: "Entre contas" },
  { type: "FX_CONVERSION", icon: Repeat, hint: "Câmbio" },
];

const STEPS = ["Tipo", "Contas", "Valores", "Detalhes", "Revisão"];

export function TransactionWizard({
  entityId, baseCurrency, accounts, categories, contacts, projects, costCenters, tags, onClose, onSaved,
}: {
  entityId: string;
  baseCurrency: string;
  accounts: AccountLite[];
  categories: CategoryLite[];
  contacts: NamedLite[];
  projects: NamedLite[];
  costCenters: NamedLite[];
  tags: TagLite[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  const [step, setStep] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [type, setType] = React.useState<string>("EXPENSE");
  const [status, setStatus] = React.useState("CONFIRMED");
  const [sourceAccountId, setSourceAccountId] = React.useState("");
  const [destAccountId, setDestAccountId] = React.useState("");
  const [originalCurrency, setOriginalCurrency] = React.useState(baseCurrency);
  const [destCurrency, setDestCurrency] = React.useState("");
  const [originalAmount, setOriginalAmount] = React.useState("");
  const [destAmount, setDestAmount] = React.useState("");
  const [exchangeRate, setExchangeRate] = React.useState("");
  const [spread, setSpread] = React.useState("0");
  const [fees, setFees] = React.useState("0");
  const [taxes, setTaxes] = React.useState("0");
  const [transferKind, setTransferKind] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [competenceDate, setCompetenceDate] = React.useState(today);
  const [dueDate, setDueDate] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [contactId, setContactId] = React.useState("");
  const [costCenterId, setCostCenterId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [selectedTags, setSelectedTags] = React.useState<string[]>([]);
  const [notes, setNotes] = React.useState("");

  const transfer = isTransferLike(type);
  const withSource = showsSource(type);
  const withDest = showsDest(type);
  const withTransferKind = TRANSFER_KIND_TYPES.includes(type as TransactionType);

  const destAcc = accounts.find((a) => a.id === destAccountId) ?? null;
  const effectiveDestCurrency = destCurrency || destAcc?.currency || originalCurrency;
  const crossCurrency = transfer && effectiveDestCurrency !== originalCurrency;
  const missingRate = crossCurrency && !exchangeRate.trim() && !destAmount.trim();

  function pickSource(id: string) {
    setSourceAccountId(id);
    const acc = accounts.find((a) => a.id === id);
    if (acc) setOriginalCurrency(acc.currency);
  }
  function pickDest(id: string) {
    setDestAccountId(id);
    const acc = accounts.find((a) => a.id === id);
    if (acc) {
      setDestCurrency(acc.currency);
      if (!withSource) setOriginalCurrency(acc.currency);
    }
  }
  function toggleTag(id: string) {
    setSelectedTags((p) => (p.includes(id) ? p.filter((t) => t !== id) : [...p, id]));
  }

  function canNext(): boolean {
    if (step === 1) {
      if (withSource && !sourceAccountId) return false;
      if (withDest && !destAccountId) return false;
      return true;
    }
    if (step === 2) return originalAmount.trim() !== "" && Number(originalAmount) > 0;
    if (step === 3) return description.trim() !== "";
    return true;
  }

  async function submit() {
    setError(null);
    setLoading(true);
    const body: Record<string, unknown> = {
      entityId, type, status, description,
      competenceDate, dueDate: dueDate || null, paymentDate: paymentDate || null,
      originalAmount, originalCurrency,
      fees: fees || "0", taxes: taxes || "0", spread: spread || "0",
      categoryId: categoryId || null, costCenterId: costCenterId || null,
      projectId: projectId || null, contactId: contactId || null, notes: notes || null,
      sourceAccountId: withSource ? sourceAccountId || null : null,
      destAccountId: withDest ? destAccountId || null : null,
      transferKind: withTransferKind ? transferKind || null : null,
      tagIds: selectedTags,
    };
    if (transfer) {
      body.destCurrency = effectiveDestCurrency || null;
      body.destAmount = destAmount.trim() || null;
      body.exchangeRate = exchangeRate.trim() || null;
    }
    try {
      await apiPost("/api/transactions", body);
      onSaved();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  const accName = (id: string) => accounts.find((a) => a.id === id)?.name ?? "—";

  return (
    <Modal
      open
      onClose={onClose}
      title="Novo lançamento"
      description="Registre uma movimentação financeira em etapas."
      className="max-w-2xl"
      footer={
        <>
          <Button variant="outline" type="button" onClick={step === 0 ? onClose : () => setStep((s) => s - 1)}>
            {step === 0 ? "Cancelar" : "Voltar"}
          </Button>
          {step < STEPS.length - 1 ? (
            <Button type="button" disabled={!canNext()} onClick={() => setStep((s) => s + 1)}>
              Continuar
            </Button>
          ) : (
            <Button type="button" disabled={loading} onClick={submit}>
              {loading && <Spinner />} <Check className="h-4 w-4" /> Criar lançamento
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <Stepper steps={STEPS} current={step} />

        {/* Passo 1: tipo & status */}
        {step === 0 && (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">Tipo de lançamento</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {QUICK.map(({ type: t, icon: Icon, hint }) => {
                  const active = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={cn(
                        "flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors",
                        active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-accent",
                      )}
                    >
                      <Icon className={cn("h-5 w-5", active ? "text-primary" : "text-muted-foreground")} />
                      <span className="text-xs font-medium leading-tight">{TRANSACTION_TYPES[t]}</span>
                      <span className="text-[10px] text-muted-foreground">{hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <Field label="Outros tipos (sócios, impostos, estornos, PF↔PJ...)">
              <div className="relative">
                <MoreHorizontal className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Select className="pl-8" value={type} onChange={(e) => setType(e.target.value)}>
                  {optionsFromMap(TRANSACTION_TYPES)}
                </Select>
              </div>
            </Field>
            <Field label="Status" hint="Use 'Previsto' para algo a pagar/receber no futuro.">
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                {optionsFromMap(TRANSACTION_STATUSES)}
              </Select>
            </Field>
          </div>
        )}

        {/* Passo 2: contas */}
        {step === 1 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {transfer
                ? "Transferências movem dinheiro entre duas contas e não contam como receita/despesa."
                : type === "INCOME"
                  ? "Selecione a conta que recebe o dinheiro."
                  : "Selecione a conta de onde o dinheiro sai."}
            </p>
            {withTransferKind && (
              <Field label="Classificação PF↔PJ" hint="Aporte, empréstimo, retirada, pró-labore, reembolso ou distribuição.">
                <Select value={transferKind} onChange={(e) => setTransferKind(e.target.value)}>
                  <option value="">—</option>
                  {optionsFromMap(TRANSFER_KINDS)}
                </Select>
              </Field>
            )}
            <div className={cn("grid grid-cols-1 gap-3", withSource && withDest && "sm:grid-cols-2")}>
              {withSource && (
                <Field label="Conta de origem" required hint="De onde o dinheiro sai">
                  <Select value={sourceAccountId} onChange={(e) => pickSource(e.target.value)}>
                    <option value="">Selecione...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.currency}) · {a.ownership}</option>
                    ))}
                  </Select>
                </Field>
              )}
              {withDest && (
                <Field label="Conta de destino" required hint="Para onde o dinheiro vai">
                  <Select value={destAccountId} onChange={(e) => pickDest(e.target.value)}>
                    <option value="">Selecione...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.currency}) · {a.ownership}</option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </div>
        )}

        {/* Passo 3: valores */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={transfer ? "Valor de saída (origem)" : "Valor"} required>
                <MoneyInput currency={originalCurrency} value={originalAmount} onValueChange={setOriginalAmount} />
              </Field>
              <Field label="Moeda" required>
                <Select value={originalCurrency} onChange={(e) => setOriginalCurrency(e.target.value)}>
                  {CURRENCY_CATALOG.map((c) => (
                    <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
                  ))}
                </Select>
              </Field>
            </div>

            {transfer && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
                <Field label="Valor de destino">
                  <MoneyInput currency={effectiveDestCurrency} value={destAmount} onValueChange={setDestAmount} placeholder="igual à origem" />
                </Field>
                <Field label="Moeda destino">
                  <Select value={effectiveDestCurrency} onChange={(e) => setDestCurrency(e.target.value)}>
                    {CURRENCY_CATALOG.map((c) => (
                      <option key={c.code} value={c.code}>{c.code}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Taxa de câmbio">
                  <Input type="number" step="any" inputMode="decimal" value={exchangeRate} onChange={(e) => setExchangeRate(e.target.value)} placeholder="origem→destino" />
                </Field>
                <Field label="Spread / IOF" className="sm:col-span-3">
                  <MoneyInput currency={originalCurrency} value={spread} onValueChange={setSpread} />
                </Field>
                {missingRate && (
                  <p className="rounded-md bg-warning/15 px-3 py-2 text-xs text-warning sm:col-span-3">
                    Conversão entre moedas distintas sem taxa informada. Informe a taxa ou o valor de destino para garantir a precisão (senão o sistema usará a taxa cadastrada, se houver).
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Tarifas">
                <MoneyInput currency={originalCurrency} value={fees} onValueChange={setFees} />
              </Field>
              <Field label="Impostos">
                <MoneyInput currency={originalCurrency} value={taxes} onValueChange={setTaxes} />
              </Field>
            </div>
          </div>
        )}

        {/* Passo 4: detalhes */}
        {step === 3 && (
          <div className="space-y-4">
            <Field label="Descrição" required>
              <Input autoFocus value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Aluguel, Salário, Compra mercado" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Competência" required>
                <Input type="date" value={competenceDate} onChange={(e) => setCompetenceDate(e.target.value)} />
              </Field>
              <Field label="Vencimento">
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
              <Field label="Pagamento">
                <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Categoria">
                <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">—</option>
                  {categories.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
                </Select>
              </Field>
              <Field label="Contato">
                <Select value={contactId} onChange={(e) => setContactId(e.target.value)}>
                  <option value="">—</option>
                  {contacts.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
                </Select>
              </Field>
              <Field label="Centro de custo">
                <Select value={costCenterId} onChange={(e) => setCostCenterId(e.target.value)}>
                  <option value="">—</option>
                  {costCenters.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
                </Select>
              </Field>
              <Field label="Projeto">
                <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">—</option>
                  {projects.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
                </Select>
              </Field>
            </div>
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
                          active ? "border-primary/30 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-accent",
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
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </Field>
          </div>
        )}

        {/* Passo 5: revisão */}
        {step === 4 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Confira o lançamento antes de criar:</p>
            <dl className="divide-y rounded-lg border text-sm">
              <Row label="Tipo" value={label(TRANSACTION_TYPES, type)} />
              <Row label="Status" value={label(TRANSACTION_STATUSES, status)} />
              <Row label="Descrição" value={description || "—"} />
              <Row label="Valor" value={formatCurrency(Number(originalAmount || 0), originalCurrency)} />
              {transfer && (
                <Row
                  label="Destino"
                  value={`${formatCurrency(Number(destAmount || originalAmount || 0), effectiveDestCurrency)}`}
                />
              )}
              {withSource && <Row label="Origem" value={accName(sourceAccountId)} />}
              {withDest && <Row label="Conta destino" value={accName(destAccountId)} />}
              <Row label="Competência" value={competenceDate} />
              {dueDate && <Row label="Vencimento" value={dueDate} />}
            </dl>
            {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
