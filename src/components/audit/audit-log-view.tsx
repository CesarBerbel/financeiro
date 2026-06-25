"use client";

import * as React from "react";
import { Eye, ScrollText } from "lucide-react";
import {
  Card,
  CardContent,
  Field,
  Select,
  Button,
  Badge,
  type BadgeProps,
  Modal,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
  EmptyState,
  optionsFromMap,
} from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { AUDIT_ACTIONS, type AuditAction } from "@/lib/constants";

interface AuditUser {
  id: string;
  name: string | null;
  email: string;
}

interface AuditRow {
  id: string;
  userId: string | null;
  entityId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  summary: string | null;
  before: string | null;
  after: string | null;
  createdAt: string;
  user: AuditUser | null;
}

type BadgeVariant = NonNullable<BadgeProps["variant"]>;

// Cor do badge por ação de auditoria.
const ACTION_VARIANT: Record<AuditAction, BadgeVariant> = {
  CREATE: "success",
  UPDATE: "default",
  DELETE: "destructive",
  CONFIRM: "success",
  CANCEL: "muted",
  RECONCILE: "secondary",
  LOGIN: "outline",
  LOGOUT: "outline",
  IMPORT: "warning",
  GENERATE: "warning",
};

function actionLabel(action: string): string {
  return AUDIT_ACTIONS[action as AuditAction] ?? action;
}

function actionVariant(action: string): BadgeVariant {
  return ACTION_VARIANT[action as AuditAction] ?? "muted";
}

function userLabel(user: AuditUser | null): string {
  if (!user) return "Sistema";
  return user.name ?? user.email;
}

/** Faz parse de uma string JSON e devolve a versão "pretty". Tolerante a erros. */
function prettyJson(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    // Não é JSON válido — exibe como veio.
    return raw;
  }
}

export function AuditLogView({ logs }: { logs: AuditRow[] }) {
  const [action, setAction] = React.useState<string>("");
  const [targetType, setTargetType] = React.useState<string>("");
  const [selected, setSelected] = React.useState<AuditRow | null>(null);

  // Tipos de alvo presentes nos registros carregados (para o filtro).
  const targetTypes = React.useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) set.add(l.targetType);
    return Array.from(set).sort();
  }, [logs]);

  const filtered = React.useMemo(
    () =>
      logs.filter(
        (l) =>
          (action === "" || l.action === action) &&
          (targetType === "" || l.targetType === targetType),
      ),
    [logs, action, targetType],
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
          <div className="w-full sm:w-56">
            <Field label="Ação">
              <Select value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="">Todas as ações</option>
                {optionsFromMap(AUDIT_ACTIONS)}
              </Select>
            </Field>
          </div>
          <div className="w-full sm:w-56">
            <Field label="Tipo de alvo">
              <Select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value)}
              >
                <option value="">Todos os tipos</option>
                {targetTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <p className="text-sm text-muted-foreground sm:ml-auto sm:pb-2.5">
            {filtered.length} de {logs.length} registro
            {logs.length === 1 ? "" : "s"}
          </p>
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="h-10 w-10" />}
          title="Nenhum registro encontrado"
          description="Ajuste os filtros para ver outros registros de auditoria."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <THead>
                <TR>
                  <TH>Data/hora</TH>
                  <TH>Usuário</TH>
                  <TH>Ação</TH>
                  <TH>Alvo</TH>
                  <TH className="text-right">Detalhes</TH>
                </TR>
              </THead>
              <TBody>
                {filtered.map((log) => (
                  <TR key={log.id}>
                    <TD className="whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatDateTime(log.createdAt)}
                    </TD>
                    <TD className="whitespace-nowrap">{userLabel(log.user)}</TD>
                    <TD>
                      <Badge variant={actionVariant(log.action)}>
                        {actionLabel(log.action)}
                      </Badge>
                    </TD>
                    <TD>
                      <div className="flex flex-col">
                        <span className="font-medium">{log.targetType}</span>
                        {log.summary && (
                          <span className="text-xs text-muted-foreground">
                            {log.summary}
                          </span>
                        )}
                      </div>
                    </TD>
                    <TD className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelected(log)}
                      >
                        <Eye className="h-3.5 w-3.5" /> Ver detalhes
                      </Button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {selected && (
        <AuditDetailsModal log={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

function AuditDetailsModal({
  log,
  onClose,
}: {
  log: AuditRow;
  onClose: () => void;
}) {
  const before = prettyJson(log.before);
  const after = prettyJson(log.after);

  return (
    <Modal
      open
      onClose={onClose}
      title="Detalhes da auditoria"
      description={`${actionLabel(log.action)} · ${log.targetType}`}
      className="max-w-2xl"
      footer={
        <Button variant="outline" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <Detail label="Data/hora" value={formatDateTime(log.createdAt)} />
          <Detail label="Usuário" value={userLabel(log.user)} />
          <Detail label="Ação" value={actionLabel(log.action)} />
          <Detail label="Tipo de alvo" value={log.targetType} />
          <Detail label="ID do alvo" value={log.targetId} mono />
          {log.summary && <Detail label="Resumo" value={log.summary} />}
        </dl>

        <JsonBlock title="Antes" content={before} />
        <JsonBlock title="Depois" content={after} />
      </div>
    </Modal>
  );
}

function Detail({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className={mono ? "font-mono text-xs break-all" : "break-words"}>
        {value}
      </dd>
    </div>
  );
}

function JsonBlock({
  title,
  content,
}: {
  title: string;
  content: string | null;
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      {content ? (
        <pre className="max-h-64 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed">
          {content}
        </pre>
      ) : (
        <p className="rounded-lg border border-dashed bg-card/50 p-3 text-xs text-muted-foreground">
          Sem dados
        </p>
      )}
    </div>
  );
}
