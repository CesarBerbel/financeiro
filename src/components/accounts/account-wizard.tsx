"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Wallet, CreditCard, Banknote, Landmark, Globe, TrendingUp, Bitcoin,
  User as UserIcon, Building2, Check,
} from "lucide-react";
import {
  Modal, Button, Input, Select, Field, MoneyInput, Stepper, Spinner, optionsFromMap,
} from "@/components/ui";
import { apiPost } from "@/lib/client";
import { formatCurrency } from "@/lib/format";
import {
  ACCOUNT_TYPES, ACCOUNT_STATUSES, OWNERSHIPS, CURRENCY_CATALOG,
  type AccountType,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

const TYPE_ICONS: Record<string, React.ElementType> = {
  CHECKING: Landmark, SAVINGS: Banknote, CASH: Banknote, CREDIT_CARD: CreditCard,
  PREPAID_CARD: CreditCard, DIGITAL: Wallet, INTERNATIONAL: Globe, INVESTMENT: TrendingUp, CRYPTO: Bitcoin,
};

const STEPS = ["Tipo", "Identificação", "Saldo", "Revisão"];

interface FormState {
  type: AccountType;
  ownership: "PF" | "PJ";
  name: string;
  institution: string;
  currency: string;
  country: string;
  initialBalance: string;
  status: string;
  creditLimit: string;
  closingDay: string;
  dueDay: string;
  notes: string;
}

export function AccountWizard({
  entityId, baseCurrency, onClose, onCreated,
}: {
  entityId: string;
  baseCurrency: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [f, setF] = React.useState<FormState>({
    type: "CHECKING",
    ownership: "PF",
    name: "",
    institution: "",
    currency: baseCurrency,
    country: "BR",
    initialBalance: "0",
    status: "ACTIVE",
    creditLimit: "",
    closingDay: "",
    dueDay: "",
    notes: "",
  });
  const set = (patch: Partial<FormState>) => setF((prev) => ({ ...prev, ...patch }));

  const isCard = f.type === "CREDIT_CARD";

  function canNext(): boolean {
    if (step === 1) return f.name.trim().length > 0;
    return true;
  }

  async function submit() {
    setError(null);
    setLoading(true);
    try {
      await apiPost("/api/accounts", {
        entityId,
        type: f.type,
        ownership: f.ownership,
        name: f.name,
        institution: f.institution || null,
        currency: f.currency,
        country: f.country,
        initialBalance: f.initialBalance || "0",
        status: f.status,
        creditLimit: isCard && f.creditLimit ? f.creditLimit : null,
        closingDay: isCard && f.closingDay ? Number(f.closingDay) : null,
        dueDay: isCard && f.dueDay ? Number(f.dueDay) : null,
        notes: f.notes || null,
      });
      onCreated();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Nova conta"
      description="Cadastre uma conta em poucos passos."
      className="max-w-xl"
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
            <Button type="button" variant="success" disabled={loading} onClick={submit}>
              {loading && <Spinner />} <Check className="h-4 w-4" /> Criar conta
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <Stepper steps={STEPS} current={step} />

        {/* Passo 1: tipo & titularidade */}
        {step === 0 && (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">Tipo de conta</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(Object.keys(ACCOUNT_TYPES) as AccountType[]).map((t) => {
                  const Icon = TYPE_ICONS[t] ?? Wallet;
                  const active = f.type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => set({ type: t })}
                      className={cn(
                        "flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors",
                        active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-accent",
                      )}
                    >
                      <Icon className={cn("h-5 w-5", active ? "text-primary" : "text-muted-foreground")} />
                      <span className="text-xs font-medium leading-tight">{ACCOUNT_TYPES[t]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Titularidade</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(OWNERSHIPS) as Array<"PF" | "PJ">).map((o) => {
                  const active = f.ownership === o;
                  const Icon = o === "PJ" ? Building2 : UserIcon;
                  return (
                    <button
                      key={o}
                      type="button"
                      onClick={() => set({ ownership: o })}
                      className={cn(
                        "flex items-center gap-2 rounded-lg border p-3 transition-colors",
                        active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-accent",
                      )}
                    >
                      <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground")} />
                      <span className="text-sm font-medium">{OWNERSHIPS[o]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Passo 2: identificação */}
        {step === 1 && (
          <div className="space-y-4">
            <Field label="Nome da conta" required>
              <Input
                autoFocus
                value={f.name}
                onChange={(e) => set({ name: e.target.value })}
                placeholder="Ex.: Nubank, Carteira, Cartão Itaú"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Instituição">
                <Input value={f.institution} onChange={(e) => set({ institution: e.target.value })} placeholder="Banco / corretora" />
              </Field>
              <Field label="País">
                <Input value={f.country} onChange={(e) => set({ country: e.target.value })} />
              </Field>
            </div>
            <Field label="Moeda" required hint="Cada conta opera em uma única moeda.">
              <Select value={f.currency} onChange={(e) => set({ currency: e.target.value })}>
                {CURRENCY_CATALOG.map((c) => (
                  <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
                ))}
              </Select>
            </Field>
          </div>
        )}

        {/* Passo 3: saldo & detalhes */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label={isCard ? "Saldo atual (dívida)" : "Saldo inicial"} required>
                <MoneyInput
                  currency={f.currency}
                  value={f.initialBalance}
                  onValueChange={(v) => set({ initialBalance: v })}
                />
              </Field>
              <Field label="Status">
                <Select value={f.status} onChange={(e) => set({ status: e.target.value })}>
                  {optionsFromMap(ACCOUNT_STATUSES)}
                </Select>
              </Field>
            </div>

            {isCard && (
              <div className="grid grid-cols-3 gap-3 rounded-lg border bg-muted/30 p-3">
                <Field label="Limite">
                  <MoneyInput currency={f.currency} value={f.creditLimit} onValueChange={(v) => set({ creditLimit: v })} />
                </Field>
                <Field label="Fechamento">
                  <Input type="number" min={1} max={31} value={f.closingDay} onChange={(e) => set({ closingDay: e.target.value })} />
                </Field>
                <Field label="Vencimento">
                  <Input type="number" min={1} max={31} value={f.dueDay} onChange={(e) => set({ dueDay: e.target.value })} />
                </Field>
              </div>
            )}

            <Field label="Observações">
              <Input value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Opcional" />
            </Field>
          </div>
        )}

        {/* Passo 4: revisão */}
        {step === 3 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Confira os dados antes de criar:</p>
            <dl className="divide-y rounded-lg border text-sm">
              <Row label="Tipo" value={ACCOUNT_TYPES[f.type]} />
              <Row label="Titularidade" value={OWNERSHIPS[f.ownership]} />
              <Row label="Nome" value={f.name || "—"} />
              {f.institution && <Row label="Instituição" value={f.institution} />}
              <Row label="Moeda" value={f.currency} />
              <Row
                label={isCard ? "Saldo atual" : "Saldo inicial"}
                value={formatCurrency(Number(f.initialBalance || 0), f.currency)}
              />
              {isCard && f.creditLimit && <Row label="Limite" value={formatCurrency(Number(f.creditLimit), f.currency)} />}
              <Row label="Status" value={ACCOUNT_STATUSES[f.status as keyof typeof ACCOUNT_STATUSES] ?? f.status} />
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
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
