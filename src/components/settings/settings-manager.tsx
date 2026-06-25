"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Coins,
  Users,
  Plus,
  Pencil,
  Trash2,
  Crown,
  ArrowRight,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  Modal,
  Input,
  Select,
  Textarea,
  Field,
  Badge,
  Spinner,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
  EmptyState,
  optionsFromMap,
} from "@/components/ui";
import { apiPost, apiPatch, apiDelete } from "@/lib/client";
import { formatDate, formatNumber } from "@/lib/format";
import {
  ENTITY_TYPES,
  TAX_ID_TYPES,
  MEMBERSHIP_ROLES,
  CURRENCY_CATALOG,
  label,
  type MembershipRole,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
//  Tipos serializados recebidos do servidor
// ---------------------------------------------------------------------------
interface EntityRow {
  id: string;
  name: string;
  type: string;
  taxIdType: string | null;
  taxId: string | null;
  baseCurrency: string;
  country: string;
  color: string;
  notes: string | null;
}

interface PersonRef {
  id: string;
  name: string;
  email: string;
}

interface MembershipRow {
  id: string;
  role: string;
  createdAt: string;
  user: PersonRef;
}

interface RateRow {
  id: string;
  baseCurrency: string;
  quoteCurrency: string;
  rate: number;
  date: string;
  source: string;
}

const SOURCE_LABELS: Record<string, string> = {
  MANUAL: "Manual",
  AUTO: "Automática",
  HISTORICAL: "Histórica",
};

type TabKey = "entity" | "fx" | "members";

const TABS: { key: TabKey; label: string; icon: React.ElementType }[] = [
  { key: "entity", label: "Entidade", icon: Building2 },
  { key: "fx", label: "Câmbio", icon: Coins },
  { key: "members", label: "Membros & Permissões", icon: Users },
];

export function SettingsManager({
  currentUserId,
  role,
  entity,
  owner,
  memberships,
  rates,
}: {
  currentUserId: string;
  role: MembershipRole;
  entity: EntityRow;
  owner: PersonRef | null;
  memberships: MembershipRow[];
  rates: RateRow[];
}) {
  const [tab, setTab] = React.useState<TabKey>("entity");
  const canWrite = role !== "VIEWER";
  const canManageMembers = role === "OWNER" || role === "ADMIN";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
        {TABS.map((t) => {
          const Icon = t.icon;
          const activeTab = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                activeTab
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "entity" && <EntityTab entity={entity} canWrite={canWrite} />}
      {tab === "fx" && <FxTab rates={rates} canWrite={canWrite} />}
      {tab === "members" && (
        <MembersTab
          entityId={entity.id}
          currentUserId={currentUserId}
          owner={owner}
          memberships={memberships}
          canManage={canManageMembers}
        />
      )}
    </div>
  );
}

// ===========================================================================
//  Aba: Entidade
// ===========================================================================
function EntityTab({ entity, canWrite }: { entity: EntityRow; canWrite: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: entity.color }}
              >
                <Building2 className="h-5 w-5" />
              </span>
              <div>
                <p className="text-lg font-semibold leading-tight">{entity.name}</p>
                <p className="text-xs text-muted-foreground">
                  {label(ENTITY_TYPES, entity.type)}
                  {entity.taxId
                    ? ` · ${label(TAX_ID_TYPES, entity.taxIdType)}: ${entity.taxId}`
                    : ""}
                </p>
              </div>
            </div>
            <Badge variant="secondary">{entity.baseCurrency}</Badge>
          </div>

          <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
            <Detail label="Tipo" value={label(ENTITY_TYPES, entity.type)} />
            <Detail label="Moeda base" value={entity.baseCurrency} />
            <Detail label="País" value={entity.country} />
            <Detail
              label="Documento"
              value={
                entity.taxId
                  ? `${label(TAX_ID_TYPES, entity.taxIdType)} — ${entity.taxId}`
                  : "—"
              }
            />
            {entity.notes && (
              <div className="sm:col-span-2">
                <Detail label="Observações" value={entity.notes} />
              </div>
            )}
          </dl>

          {canWrite && (
            <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil className="h-3.5 w-3.5" /> Editar entidade
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setCreating(true)}>
                <Plus className="h-3.5 w-3.5" /> Nova entidade
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {editing && (
        <EntityFormModal
          entity={entity}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            router.refresh();
          }}
        />
      )}
      {creating && (
        <EntityFormModal
          entity={null}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function Detail({ label: l, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{l}</dt>
      <dd className="mt-0.5 break-words">{value}</dd>
    </div>
  );
}

function EntityFormModal({
  entity,
  onClose,
  onSaved,
}: {
  entity: EntityRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    for (const k of ["taxIdType", "taxId", "notes"]) {
      if (body[k] === "") body[k] = null;
    }
    try {
      if (entity) {
        await apiPatch(`/api/entities/${entity.id}`, body);
      } else {
        await apiPost("/api/entities", body);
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
      title={entity ? "Editar entidade" : "Nova entidade"}
      description="Dados cadastrais da pessoa física ou jurídica."
    >
      <form id="entity-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" required>
          <Input
            name="name"
            defaultValue={entity?.name}
            required
            placeholder="Ex.: João Silva, Minha Empresa Ltda"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo" required>
            <Select name="type" defaultValue={entity?.type ?? "PF"}>
              {optionsFromMap(ENTITY_TYPES)}
            </Select>
          </Field>
          <Field label="Moeda base" required>
            <Select name="baseCurrency" defaultValue={entity?.baseCurrency ?? "BRL"}>
              {CURRENCY_CATALOG.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo de documento">
            <Select name="taxIdType" defaultValue={entity?.taxIdType ?? ""}>
              <option value="">—</option>
              {optionsFromMap(TAX_ID_TYPES)}
            </Select>
          </Field>
          <Field label="Documento">
            <Input
              name="taxId"
              defaultValue={entity?.taxId ?? ""}
              placeholder="CPF / CNPJ / etc."
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="País" required>
            <Input name="country" defaultValue={entity?.country ?? "BR"} required />
          </Field>
          <Field label="Cor">
            <Input
              name="color"
              type="color"
              defaultValue={entity?.color ?? "#2563eb"}
              className="h-10 p-1"
            />
          </Field>
        </div>

        <Field label="Observações">
          <Textarea name="notes" defaultValue={entity?.notes ?? ""} rows={2} />
        </Field>

        {error && (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        )}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" form="entity-form" disabled={loading}>
          {loading && <Spinner />} {entity ? "Salvar" : "Criar entidade"}
        </Button>
      </div>
    </Modal>
  );
}

// ===========================================================================
//  Aba: Câmbio
// ===========================================================================
function FxTab({ rates, canWrite }: { rates: RateRow[]; canWrite: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 text-sm text-muted-foreground">
          As taxas são globais (compartilhadas entre todas as entidades). Taxas históricas
          <strong className="text-foreground"> nunca são sobrescritas</strong>: cada combinação de
          par, data e origem é única. Para registrar uma correção, cadastre a mesma data usando outra
          origem.
        </CardContent>
      </Card>

      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Nova taxa
          </Button>
        </div>
      )}

      {rates.length === 0 ? (
        <EmptyState
          icon={<Coins className="h-10 w-10" />}
          title="Nenhuma taxa cadastrada"
          description="Cadastre taxas de câmbio para converter valores entre moedas nos relatórios."
          action={
            canWrite ? (
              <Button onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" /> Nova taxa
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <THead>
                <TR>
                  <TH>Par</TH>
                  <TH>Taxa</TH>
                  <TH>Data</TH>
                  <TH>Origem</TH>
                  {canWrite && <TH className="text-right">Ações</TH>}
                </TR>
              </THead>
              <TBody>
                {rates.map((r) => (
                  <RateRowItem
                    key={r.id}
                    rate={r}
                    canWrite={canWrite}
                    onChanged={() => router.refresh()}
                  />
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {open && (
        <RateFormModal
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

function RateRowItem({
  rate,
  canWrite,
  onChanged,
}: {
  rate: RateRow;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);

  async function remove() {
    if (!confirm(`Remover a taxa ${rate.baseCurrency}/${rate.quoteCurrency} de ${formatDate(rate.date)}?`))
      return;
    setBusy(true);
    try {
      await apiDelete(`/api/exchange-rates/${rate.id}`);
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <TR>
      <TD className="font-medium">
        {rate.baseCurrency}
        <ArrowRight className="mx-1 inline h-3 w-3 text-muted-foreground" />
        {rate.quoteCurrency}
      </TD>
      <TD className="tabular-nums">{formatNumber(rate.rate, 6)}</TD>
      <TD>{formatDate(rate.date)}</TD>
      <TD>
        <Badge variant="muted">{SOURCE_LABELS[rate.source] ?? rate.source}</Badge>
      </TD>
      {canWrite && (
        <TD className="text-right">
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={remove}
            disabled={busy}
          >
            {busy ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}
          </Button>
        </TD>
      )}
    </TR>
  );
}

function RateFormModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    try {
      await apiPost("/api/exchange-rates", body);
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
      title="Nova taxa de câmbio"
      description="1 unidade da moeda base equivale a 'taxa' unidades da moeda cotada."
    >
      <form id="rate-form" onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Moeda base" required>
            <Select name="baseCurrency" defaultValue="USD">
              {CURRENCY_CATALOG.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Moeda cotada" required>
            <Select name="quoteCurrency" defaultValue="BRL">
              {CURRENCY_CATALOG.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Taxa" required hint="Ex.: 5,40">
            <Input name="rate" type="number" step="any" required placeholder="0,00" />
          </Field>
          <Field label="Data" required>
            <Input name="date" type="date" defaultValue={today} required />
          </Field>
        </div>

        <Field label="Origem" required>
          <Select name="source" defaultValue="MANUAL">
            {optionsFromMap(SOURCE_LABELS)}
          </Select>
        </Field>

        <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          Taxas já registradas para o mesmo par, data e origem não são sobrescritas.
        </p>

        {error && (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        )}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" form="rate-form" disabled={loading}>
          {loading && <Spinner />} Cadastrar taxa
        </Button>
      </div>
    </Modal>
  );
}

// ===========================================================================
//  Aba: Membros & Permissões
// ===========================================================================
function MembersTab({
  entityId,
  currentUserId,
  owner,
  memberships,
  canManage,
}: {
  entityId: string;
  currentUserId: string;
  owner: PersonRef | null;
  memberships: MembershipRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Adicionar membro
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <THead>
              <TR>
                <TH>Usuário</TH>
                <TH>E-mail</TH>
                <TH>Papel</TH>
                {canManage && <TH className="text-right">Ações</TH>}
              </TR>
            </THead>
            <TBody>
              {owner && (
                <TR>
                  <TD className="font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <Crown className="h-3.5 w-3.5 text-warning" />
                      {owner.name}
                      {owner.id === currentUserId && (
                        <span className="text-xs text-muted-foreground">(você)</span>
                      )}
                    </span>
                  </TD>
                  <TD className="text-muted-foreground">{owner.email}</TD>
                  <TD>
                    <Badge variant="default">{MEMBERSHIP_ROLES.OWNER}</Badge>
                  </TD>
                  {canManage && <TD className="text-right text-xs text-muted-foreground">—</TD>}
                </TR>
              )}

              {memberships.map((m) => (
                <MemberRowItem
                  key={m.id}
                  membership={m}
                  currentUserId={currentUserId}
                  canManage={canManage}
                  onChanged={() => router.refresh()}
                />
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      {memberships.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nenhum membro adicional. {canManage ? "Convide pessoas pelo e-mail cadastrado." : ""}
        </p>
      )}

      {open && (
        <MemberFormModal
          entityId={entityId}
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

function MemberRowItem({
  membership,
  currentUserId,
  canManage,
  onChanged,
}: {
  membership: MembershipRow;
  currentUserId: string;
  canManage: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);

  async function remove() {
    if (!confirm(`Remover ${membership.user.name} desta entidade?`)) return;
    setBusy(true);
    try {
      await apiDelete(`/api/memberships/${membership.id}`);
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <TR>
      <TD className="font-medium">
        {membership.user.name}
        {membership.user.id === currentUserId && (
          <span className="ml-1.5 text-xs text-muted-foreground">(você)</span>
        )}
      </TD>
      <TD className="text-muted-foreground">{membership.user.email}</TD>
      <TD>
        <Badge variant="secondary">
          {label(MEMBERSHIP_ROLES, membership.role)}
        </Badge>
      </TD>
      {canManage && (
        <TD className="text-right">
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={remove}
            disabled={busy}
          >
            {busy ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}
          </Button>
        </TD>
      )}
    </TR>
  );
}

// Papéis atribuíveis a membros (OWNER não é atribuível — é o dono da entidade).
const ASSIGNABLE_ROLES: Record<string, string> = {
  ADMIN: MEMBERSHIP_ROLES.ADMIN,
  EDITOR: MEMBERSHIP_ROLES.EDITOR,
  VIEWER: MEMBERSHIP_ROLES.VIEWER,
};

function MemberFormModal({
  entityId,
  onClose,
  onSaved,
}: {
  entityId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;
    try {
      await apiPost("/api/memberships", body);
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
      title="Adicionar membro"
      description="O usuário precisa já ter uma conta cadastrada com este e-mail."
    >
      <form id="member-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="E-mail do usuário" required>
          <Input name="email" type="email" required placeholder="pessoa@exemplo.com" />
        </Field>
        <Field label="Papel" required hint="Define o nível de permissão na entidade.">
          <Select name="role" defaultValue="EDITOR">
            {optionsFromMap(ASSIGNABLE_ROLES)}
          </Select>
        </Field>

        {error && (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        )}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" form="member-form" disabled={loading}>
          {loading && <Spinner />} Adicionar
        </Button>
      </div>
    </Modal>
  );
}
