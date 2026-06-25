"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Plus, Pencil, Trash2, Users, Search, Mail, Phone,
} from "lucide-react";
import {
  Button, Card, CardContent, Modal, Input, Select, Field, Textarea, Badge, Spinner,
  Table, THead, TBody, TR, TH, TD, optionsFromMap, EmptyState,
} from "@/components/ui";
import { apiPost, apiPatch, apiDelete } from "@/lib/client";
import { formatCurrency } from "@/lib/format";
import { CONTACT_TYPES, type ContactType } from "@/lib/constants";

interface ContactRow {
  id: string;
  name: string;
  type: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  transactionCount: number;
  totalMoved: number;
}

const TYPE_VARIANT: Record<ContactType, "default" | "secondary" | "outline"> = {
  CUSTOMER: "default",
  SUPPLIER: "secondary",
  BOTH: "outline",
};

const FILTER_OPTIONS: Record<string, string> = {
  ALL: "Todos os tipos",
  CUSTOMER: "Clientes",
  SUPPLIER: "Fornecedores",
  BOTH: "Cliente/Fornecedor",
};

export function ContactsManager({
  entityId, baseCurrency, contacts, canWrite,
}: {
  entityId: string;
  baseCurrency: string;
  contacts: ContactRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ContactRow | null>(null);
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("ALL");

  function openNew() {
    setEditing(null);
    setOpen(true);
  }
  function openEdit(contact: ContactRow) {
    setEditing(contact);
    setOpen(true);
  }

  const filtered = React.useMemo(() => {
    const term = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (typeFilter !== "ALL" && c.type !== typeFilter) return false;
      if (!term) return true;
      return (
        c.name.toLowerCase().includes(term) ||
        (c.email ?? "").toLowerCase().includes(term) ||
        (c.taxId ?? "").toLowerCase().includes(term) ||
        (c.phone ?? "").toLowerCase().includes(term)
      );
    });
  }, [contacts, search, typeFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail, documento…"
              className="pl-8"
            />
          </div>
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="sm:w-52"
          >
            {optionsFromMap(FILTER_OPTIONS)}
          </Select>
        </div>
        {canWrite && (
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> Novo contato
          </Button>
        )}
      </div>

      {contacts.length === 0 ? (
        <EmptyState
          icon={<Users className="h-10 w-10" />}
          title="Nenhum contato cadastrado"
          description="Cadastre seus clientes e fornecedores para vinculá-los aos lançamentos."
          action={canWrite ? <Button onClick={openNew}><Plus className="h-4 w-4" /> Novo contato</Button> : undefined}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-10 w-10" />}
          title="Nenhum contato encontrado"
          description="Ajuste a busca ou o filtro de tipo."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <THead>
                <TR>
                  <TH>Nome</TH>
                  <TH>Tipo</TH>
                  <TH>Documento</TH>
                  <TH>Contato</TH>
                  <TH className="text-right">Lançamentos</TH>
                  <TH className="text-right">Movimentado</TH>
                  {canWrite && <TH className="text-right">Ações</TH>}
                </TR>
              </THead>
              <TBody>
                {filtered.map((c) => (
                  <TR key={c.id}>
                    <TD>
                      <p className="font-medium leading-tight">{c.name}</p>
                      {c.notes && (
                        <p className="text-xs text-muted-foreground line-clamp-1">{c.notes}</p>
                      )}
                    </TD>
                    <TD>
                      <Badge variant={TYPE_VARIANT[c.type as ContactType] ?? "outline"}>
                        {CONTACT_TYPES[c.type as ContactType] ?? c.type}
                      </Badge>
                    </TD>
                    <TD className="tabular-nums text-muted-foreground">{c.taxId || "—"}</TD>
                    <TD>
                      <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                        {c.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3 w-3" /> {c.email}
                          </span>
                        )}
                        {c.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" /> {c.phone}
                          </span>
                        )}
                        {!c.email && !c.phone && <span>—</span>}
                      </div>
                    </TD>
                    <TD className="text-right tabular-nums">{c.transactionCount}</TD>
                    <TD className="text-right tabular-nums">
                      {formatCurrency(c.totalMoved, baseCurrency)}
                    </TD>
                    {canWrite && (
                      <TD className="text-right">
                        <ContactActions
                          contact={c}
                          onEdit={() => openEdit(c)}
                          onChanged={() => router.refresh()}
                        />
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {open && (
        <ContactFormModal
          entityId={entityId}
          contact={editing}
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

function ContactActions({
  contact, onEdit, onChanged,
}: {
  contact: ContactRow;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);

  async function remove() {
    const extra = contact.transactionCount > 0
      ? ` Ele será desvinculado de ${contact.transactionCount} lançamento(s).`
      : "";
    if (!confirm(`Excluir o contato "${contact.name}"?${extra}`)) return;
    setBusy(true);
    try {
      await apiDelete(`/api/contacts/${contact.id}`);
      onChanged();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={onEdit}>
        <Pencil className="h-3.5 w-3.5" /> Editar
      </Button>
      <Button variant="ghost" size="sm" className="text-destructive" onClick={remove} disabled={busy}>
        {busy ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />} Excluir
      </Button>
    </div>
  );
}

function ContactFormModal({
  entityId, contact, onClose, onSaved,
}: {
  entityId: string;
  contact: ContactRow | null;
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
    // normaliza vazios opcionais
    for (const k of ["taxId", "email", "phone", "notes"]) {
      if (body[k] === "") body[k] = null;
    }
    try {
      if (contact) {
        await apiPatch(`/api/contacts/${contact.id}`, body);
      } else {
        await apiPost("/api/contacts", body);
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
      title={contact ? "Editar contato" : "Novo contato"}
      description="Informe os dados do cliente ou fornecedor."
    >
      <form id="contact-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" required>
          <Input name="name" defaultValue={contact?.name} required placeholder="Ex.: Acme Ltda, João Silva" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo" required>
            <Select name="type" defaultValue={contact?.type ?? "BOTH"}>
              {optionsFromMap(CONTACT_TYPES)}
            </Select>
          </Field>
          <Field label="Documento (CPF/CNPJ)">
            <Input name="taxId" defaultValue={contact?.taxId ?? ""} placeholder="Opcional" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="E-mail">
            <Input name="email" type="email" defaultValue={contact?.email ?? ""} placeholder="contato@exemplo.com" />
          </Field>
          <Field label="Telefone">
            <Input name="phone" defaultValue={contact?.phone ?? ""} placeholder="(00) 00000-0000" />
          </Field>
        </div>
        <Field label="Observações">
          <Textarea name="notes" defaultValue={contact?.notes ?? ""} rows={2} />
        </Field>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="contact-form" disabled={loading}>
          {loading && <Spinner />} {contact ? "Salvar" : "Criar contato"}
        </Button>
      </div>
    </Modal>
  );
}
