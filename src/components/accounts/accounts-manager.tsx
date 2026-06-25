"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Trash2, Wallet, CreditCard, Banknote, Landmark, Globe, TrendingUp, Bitcoin } from "lucide-react";
import {
  Button, Card, CardContent, Modal, Input, MoneyInput, Select, Field, Textarea, Badge, Spinner,
  optionsFromMap, EmptyState,
} from "@/components/ui";
import { AccountWizard } from "./account-wizard";
import { apiPost, apiPatch, apiDelete } from "@/lib/client";
import { formatCurrency } from "@/lib/format";
import {
  ACCOUNT_TYPES, ACCOUNT_STATUSES, OWNERSHIPS, CURRENCY_CATALOG,
  type AccountType,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

interface AccountRow {
  id: string;
  name: string;
  type: string;
  institution: string | null;
  currency: string;
  initialBalance: number;
  ownership: string;
  country: string;
  status: string;
  creditLimit: number | null;
  closingDay: number | null;
  dueDay: number | null;
  notes: string | null;
  balance: number;
  balanceInBase: number;
}

const TYPE_ICONS: Record<string, React.ElementType> = {
  CHECKING: Landmark, SAVINGS: Banknote, CASH: Banknote, CREDIT_CARD: CreditCard,
  PREPAID_CARD: CreditCard, DIGITAL: Wallet, INTERNATIONAL: Globe, INVESTMENT: TrendingUp, CRYPTO: Bitcoin,
};

export function AccountsManager({
  entityId, baseCurrency, accounts, canWrite,
}: {
  entityId: string;
  baseCurrency: string;
  accounts: AccountRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<AccountRow | null>(null);

  function openNew() {
    setWizardOpen(true);
  }
  function openEdit(acc: AccountRow) {
    setEditing(acc);
    setOpen(true);
  }

  const active = accounts.filter((a) => a.status !== "ARCHIVED");
  const archived = accounts.filter((a) => a.status === "ARCHIVED");

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> Nova conta
          </Button>
        </div>
      )}

      {accounts.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-10 w-10" />}
          title="Nenhuma conta cadastrada"
          description="Cadastre sua primeira conta bancária, carteira ou cartão."
          action={canWrite ? <Button onClick={openNew}><Plus className="h-4 w-4" /> Nova conta</Button> : undefined}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {active.map((acc) => (
            <AccountCard key={acc.id} acc={acc} baseCurrency={baseCurrency} canWrite={canWrite} onEdit={() => openEdit(acc)} onChanged={() => router.refresh()} />
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <div>
          <p className="mb-2 mt-4 text-sm font-medium text-muted-foreground">Arquivadas</p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {archived.map((acc) => (
              <AccountCard key={acc.id} acc={acc} baseCurrency={baseCurrency} canWrite={canWrite} onEdit={() => openEdit(acc)} onChanged={() => router.refresh()} />
            ))}
          </div>
        </div>
      )}

      {wizardOpen && (
        <AccountWizard
          entityId={entityId}
          baseCurrency={baseCurrency}
          onClose={() => setWizardOpen(false)}
          onCreated={() => {
            setWizardOpen(false);
            router.refresh();
          }}
        />
      )}

      {open && (
        <AccountFormModal
          entityId={entityId}
          baseCurrency={baseCurrency}
          account={editing}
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

function AccountCard({
  acc, baseCurrency, canWrite, onEdit, onChanged,
}: {
  acc: AccountRow;
  baseCurrency: string;
  canWrite: boolean;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const Icon = TYPE_ICONS[acc.type] ?? Wallet;
  const [busy, setBusy] = React.useState(false);
  const negative = acc.balance < 0;

  async function remove() {
    if (!confirm(`Excluir/arquivar a conta "${acc.name}"?`)) return;
    setBusy(true);
    try {
      await apiDelete(`/api/accounts/${acc.id}`);
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card className={cn(acc.status === "ARCHIVED" && "opacity-60")}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <div>
              <p className="font-medium leading-tight">{acc.name}</p>
              <p className="text-xs text-muted-foreground">
                {ACCOUNT_TYPES[acc.type as AccountType] ?? acc.type}
                {acc.institution ? ` · ${acc.institution}` : ""}
              </p>
            </div>
          </div>
          <Badge variant={acc.ownership === "PJ" ? "default" : "secondary"}>{acc.ownership}</Badge>
        </div>

        <div className="mt-3">
          <p className={cn("text-xl font-bold tabular-nums", negative ? "text-destructive" : "text-foreground")}>
            {formatCurrency(acc.balance, acc.currency)}
          </p>
          {acc.currency !== baseCurrency && (
            <p className="text-xs text-muted-foreground">
              ≈ {formatCurrency(acc.balanceInBase, baseCurrency)}
            </p>
          )}
        </div>

        {canWrite && (
          <div className="mt-3 flex gap-1 border-t pt-3">
            <Button variant="ghost" size="sm" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" /> Editar
            </Button>
            <Button variant="ghost" size="sm" className="text-destructive" onClick={remove} disabled={busy}>
              {busy ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />} Excluir
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AccountFormModal({
  entityId, baseCurrency, account, onClose, onSaved,
}: {
  entityId: string;
  baseCurrency: string;
  account: AccountRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [type, setType] = React.useState(account?.type ?? "CHECKING");
  const [currency, setCurrency] = React.useState(account?.currency ?? baseCurrency);
  const isCard = type === "CREDIT_CARD";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;
    // normaliza vazios opcionais
    for (const k of ["creditLimit", "closingDay", "dueDay"]) {
      if (body[k] === "") body[k] = null;
    }
    try {
      if (account) {
        await apiPatch(`/api/accounts/${account.id}`, body);
      } else {
        await apiPost("/api/accounts", body);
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
      title={account ? "Editar conta" : "Nova conta"}
      description="Informe os dados da conta financeira."
    >
      <form id="account-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" required>
          <Input name="name" defaultValue={account?.name} required placeholder="Ex.: Nubank, Carteira, Cartão Itaú" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo" required>
            <Select name="type" value={type} onChange={(e) => setType(e.target.value)}>
              {optionsFromMap(ACCOUNT_TYPES)}
            </Select>
          </Field>
          <Field label="Titularidade" required>
            <Select name="ownership" defaultValue={account?.ownership ?? "PF"}>
              {optionsFromMap(OWNERSHIPS)}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Instituição">
            <Input name="institution" defaultValue={account?.institution ?? ""} placeholder="Banco / corretora" />
          </Field>
          <Field label="Moeda" required>
            <Select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCY_CATALOG.map((c) => (
                <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Saldo inicial" required>
            <MoneyInput name="initialBalance" currency={currency} defaultValue={account?.initialBalance ?? 0} required />
          </Field>
          <Field label="Status">
            <Select name="status" defaultValue={account?.status ?? "ACTIVE"}>
              {optionsFromMap(ACCOUNT_STATUSES)}
            </Select>
          </Field>
        </div>

        {isCard && (
          <div className="grid grid-cols-3 gap-3 rounded-lg border bg-muted/30 p-3">
            <Field label="Limite">
              <MoneyInput name="creditLimit" currency={currency} defaultValue={account?.creditLimit ?? ""} />
            </Field>
            <Field label="Fechamento">
              <Input name="closingDay" type="number" min={1} max={31} defaultValue={account?.closingDay ?? ""} />
            </Field>
            <Field label="Vencimento">
              <Input name="dueDay" type="number" min={1} max={31} defaultValue={account?.dueDay ?? ""} />
            </Field>
          </div>
        )}

        <Field label="País">
          <Input name="country" defaultValue={account?.country ?? "BR"} />
        </Field>
        <Field label="Observações">
          <Textarea name="notes" defaultValue={account?.notes ?? ""} rows={2} />
        </Field>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="account-form" disabled={loading}>
          {loading && <Spinner />} {account ? "Salvar" : "Criar conta"}
        </Button>
      </div>
    </Modal>
  );
}
