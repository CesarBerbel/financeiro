"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileText,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Ban,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Field,
  Select,
  Textarea,
  Badge,
  Spinner,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
  StatCard,
  EmptyState,
} from "@/components/ui";
import { apiPost } from "@/lib/client";
import { formatCurrency, formatDate } from "@/lib/format";
import { CURRENCY_CATALOG, ACCOUNT_TYPES, type AccountType } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface AccountOption {
  id: string;
  name: string;
  currency: string;
  type: string;
}

interface PreviewResult {
  headers: string[];
  rows: Record<string, string>[];
  rowCount: number;
  delimiter: string;
}

interface Mapping {
  date: string;
  description: string;
  amount: string;
  currency: string;
  externalId: string;
}

interface CommitResult {
  batchId: string;
  rowCount: number;
  importedCount: number;
  duplicateCount: number;
  skippedCount: number;
  errors: { row: number; message: string }[];
}

interface InterpretedRow {
  index: number;
  date: Date | null;
  description: string;
  amount: number | null;
  currency: string;
  valid: boolean;
  duplicate: boolean;
}

const CSV_EXAMPLE = `data;descricao;valor
05/06/2026;Mercado Pão de Açúcar;-235,90
06/06/2026;Salário;5.000,00
07/06/2026;Assinatura Streaming;-39,90`;

// ---------------------------------------------------------------------------
//  Heurística client-side só para a PRÉVIA (o servidor reinterpreta de fato).
// ---------------------------------------------------------------------------

function parseAmountClient(input: string): number | null {
  if (input == null) return null;
  let s = String(input).trim();
  if (s === "") return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) {
    s = s.slice(1).trim();
  }
  s = s.replace(/[^0-9.,]/g, "");
  if (s === "") return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma !== -1) {
    s = s.replace(/\./g, "").replace(",", ".");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

function parseDateClient(input: string): Date | null {
  if (!input) return null;
  const s = String(input).trim();
  if (s === "") return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return new Date(Date.UTC(y, mo - 1, d));
    return null;
  }
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return new Date(Date.UTC(y, mo - 1, d));
    return null;
  }
  return null;
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Adivinha qual coluna corresponde a um campo pelo nome do cabeçalho. */
function guessColumn(headers: string[], candidates: string[]): string {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "");
  for (const cand of candidates) {
    const found = headers.find((h) => norm(h).includes(cand));
    if (found) return found;
  }
  return "";
}

export function ImportWizard({
  entityId,
  baseCurrency,
  accounts,
  canWrite,
}: {
  entityId: string;
  baseCurrency: string;
  accounts: AccountOption[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(1);

  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");
  const [csv, setCsv] = React.useState("");
  const [fileName, setFileName] = React.useState("");

  const [preview, setPreview] = React.useState<PreviewResult | null>(null);
  const [mapping, setMapping] = React.useState<Mapping>({
    date: "",
    description: "",
    amount: "",
    currency: "",
    externalId: "",
  });

  const [result, setResult] = React.useState<CommitResult | null>(null);

  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const selectedAccount = accounts.find((a) => a.id === accountId) ?? null;

  if (!canWrite) {
    return (
      <Card className="mt-4">
        <CardContent className="p-6">
          <EmptyState
            icon={<Ban className="h-10 w-10" />}
            title="Sem permissão para importar"
            description="Seu perfil é apenas de leitura nesta entidade. Peça a um editor ou administrador para realizar a importação."
          />
        </CardContent>
      </Card>
    );
  }

  if (accounts.length === 0) {
    return (
      <Card className="mt-4">
        <CardContent className="p-6">
          <EmptyState
            icon={<Upload className="h-10 w-10" />}
            title="Nenhuma conta disponível"
            description="Cadastre uma conta antes de importar um extrato."
          />
        </CardContent>
      </Card>
    );
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsv(String(reader.result ?? ""));
    };
    reader.onerror = () => setError("Não foi possível ler o arquivo.");
    reader.readAsText(file);
  }

  async function runPreview() {
    setError(null);
    if (!accountId) {
      setError("Selecione a conta de destino.");
      return;
    }
    if (csv.trim() === "") {
      setError("Cole o conteúdo do CSV ou envie um arquivo.");
      return;
    }
    setLoading(true);
    try {
      const data = await apiPost<PreviewResult>("/api/import/preview", {
        entityId,
        csv,
      });
      setPreview(data);
      // Pré-mapeamento automático por nome de coluna.
      setMapping({
        date: guessColumn(data.headers, ["data", "date", "dt"]),
        description: guessColumn(data.headers, [
          "descric",
          "histor",
          "memo",
          "descr",
          "lancamento",
          "title",
          "name",
        ]),
        amount: guessColumn(data.headers, ["valor", "amount", "value", "montante"]),
        currency: guessColumn(data.headers, ["moeda", "currency", "ccy"]),
        externalId: guessColumn(data.headers, ["id", "fitid", "identificador"]),
      });
      setStep(2);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function goToReview() {
    setError(null);
    if (!mapping.date || !mapping.description || !mapping.amount) {
      setError("Mapeie ao menos as colunas de data, descrição e valor.");
      return;
    }
    setStep(3);
  }

  // Interpreta as linhas para a prévia (passo 3), marcando duplicidades
  // internas (entre as próprias linhas do arquivo) por conta+valor+data.
  const interpreted: InterpretedRow[] = React.useMemo(() => {
    if (!preview) return [];
    const seen = new Set<string>();
    return preview.rows.map((r, index) => {
      const date = parseDateClient(r[mapping.date] ?? "");
      const amount = parseAmountClient(r[mapping.amount] ?? "");
      const description = (r[mapping.description] ?? "").trim();
      const currency =
        (mapping.currency ? (r[mapping.currency] ?? "").trim() : "") ||
        selectedAccount?.currency ||
        baseCurrency;
      const valid =
        date !== null && amount !== null && amount !== 0 && description !== "";
      let duplicate = false;
      if (valid && date && amount !== null) {
        const key = `${dayKey(date)}|${Math.abs(amount).toFixed(2)}`;
        if (seen.has(key)) duplicate = true;
        else seen.add(key);
      }
      return { index, date, description, amount, currency, valid, duplicate };
    });
  }, [preview, mapping, selectedAccount, baseCurrency]);

  const validRows = interpreted.filter((r) => r.valid);
  const invalidCount = interpreted.length - validRows.length;
  const probableDuplicates = interpreted.filter((r) => r.duplicate).length;

  async function runCommit() {
    if (!preview) return;
    setError(null);
    setLoading(true);
    try {
      const data = await apiPost<CommitResult>("/api/import/commit", {
        entityId,
        accountId,
        mapping: {
          date: mapping.date,
          description: mapping.description,
          amount: mapping.amount,
          currency: mapping.currency || undefined,
          externalId: mapping.externalId || undefined,
        },
        rows: preview.rows,
        fileName: fileName || "extrato.csv",
      });
      setResult(data);
      setStep(4);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setStep(1);
    setCsv("");
    setFileName("");
    setPreview(null);
    setResult(null);
    setError(null);
    setMapping({ date: "", description: "", amount: "", currency: "", externalId: "" });
  }

  return (
    <div className="mt-4 space-y-4">
      <Stepper step={step} />

      {error && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {step === 1 && (
        <StepUpload
          accounts={accounts}
          accountId={accountId}
          setAccountId={setAccountId}
          csv={csv}
          setCsv={setCsv}
          fileName={fileName}
          onFile={onFile}
          loading={loading}
          onNext={runPreview}
        />
      )}

      {step === 2 && preview && (
        <StepMapping
          preview={preview}
          mapping={mapping}
          setMapping={setMapping}
          onBack={() => setStep(1)}
          onNext={goToReview}
        />
      )}

      {step === 3 && (
        <StepReview
          account={selectedAccount}
          baseCurrency={baseCurrency}
          rows={interpreted}
          validCount={validRows.length}
          invalidCount={invalidCount}
          probableDuplicates={probableDuplicates}
          loading={loading}
          onBack={() => setStep(2)}
          onCommit={runCommit}
        />
      )}

      {step === 4 && result && (
        <StepResult
          result={result}
          account={selectedAccount}
          onRestart={reset}
        />
      )}

      <CsvHelp />
    </div>
  );
}

// ---------------------------------------------------------------------------
//  Indicador de passos
// ---------------------------------------------------------------------------

const STEPS = [
  { n: 1, label: "Arquivo" },
  { n: 2, label: "Mapear colunas" },
  { n: 3, label: "Conferir" },
  { n: 4, label: "Resultado" },
];

function Stepper({ step }: { step: number }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {STEPS.map((s, i) => (
        <React.Fragment key={s.n}>
          <div
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1 text-sm",
              step === s.n
                ? "border-primary bg-primary/10 text-primary"
                : step > s.n
                  ? "border-success/30 bg-success/10 text-success"
                  : "border-border text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex h-5 w-5 items-center justify-center rounded-full text-xs font-semibold",
                step >= s.n ? "bg-current/20" : "bg-muted",
              )}
            >
              {step > s.n ? <CheckCircle2 className="h-4 w-4" /> : s.n}
            </span>
            {s.label}
          </div>
          {i < STEPS.length - 1 && (
            <span className="hidden h-px w-6 bg-border sm:block" />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
//  Passo 1 — escolher conta + CSV
// ---------------------------------------------------------------------------

function StepUpload({
  accounts,
  accountId,
  setAccountId,
  csv,
  setCsv,
  fileName,
  onFile,
  loading,
  onNext,
}: {
  accounts: AccountOption[];
  accountId: string;
  setAccountId: (v: string) => void;
  csv: string;
  setCsv: (v: string) => void;
  fileName: string;
  onFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  loading: boolean;
  onNext: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>1. Conta e arquivo</CardTitle>
        <CardDescription>
          Escolha a conta que receberá os lançamentos e cole ou envie o extrato em CSV.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Field label="Conta de destino" required>
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {ACCOUNT_TYPES[a.type as AccountType] ?? a.type} ({a.currency})
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Enviar arquivo CSV" hint="O arquivo é lido localmente no navegador.">
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed bg-muted/30 px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/50">
            <Upload className="h-4 w-4" />
            <span>{fileName ? fileName : "Selecionar arquivo .csv"}</span>
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              className="hidden"
              onChange={onFile}
            />
          </label>
        </Field>

        <Field label="Ou cole o conteúdo CSV" required>
          <Textarea
            rows={8}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            placeholder={CSV_EXAMPLE}
            className="font-mono text-xs"
          />
        </Field>
      </CardContent>
      <div className="flex justify-end gap-2 border-t p-4">
        <Button onClick={onNext} disabled={loading}>
          {loading ? <Spinner /> : <ArrowRight className="h-4 w-4" />} Analisar CSV
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
//  Passo 2 — mapear colunas
// ---------------------------------------------------------------------------

function StepMapping({
  preview,
  mapping,
  setMapping,
  onBack,
  onNext,
}: {
  preview: PreviewResult;
  mapping: Mapping;
  setMapping: React.Dispatch<React.SetStateAction<Mapping>>;
  onBack: () => void;
  onNext: () => void;
}) {
  const sample = preview.rows.slice(0, 5);

  function colSelect(
    key: keyof Mapping,
    withEmpty: boolean,
    emptyLabel = "— Não mapear —",
  ) {
    return (
      <Select
        value={mapping[key]}
        onChange={(e) => setMapping((m) => ({ ...m, [key]: e.target.value }))}
      >
        {withEmpty && <option value="">{emptyLabel}</option>}
        {!withEmpty && <option value="">— Selecione —</option>}
        {preview.headers.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </Select>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>2. Mapear colunas</CardTitle>
        <CardDescription>
          {preview.rowCount} linha(s) detectada(s) · separador &quot;
          {preview.delimiter === ";" ? "ponto e vírgula" : "vírgula"}&quot;. Indique quais
          colunas correspondem a cada campo.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Data" required>
            {colSelect("date", false)}
          </Field>
          <Field label="Descrição" required>
            {colSelect("description", false)}
          </Field>
          <Field
            label="Valor"
            required
            hint="Negativo = despesa · Positivo = receita"
          >
            {colSelect("amount", false)}
          </Field>
          <Field label="Moeda (opcional)">{colSelect("currency", true)}</Field>
          <Field label="ID externo (opcional)" hint="Para conciliação futura">
            {colSelect("externalId", true)}
          </Field>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-muted-foreground">
            Amostra do arquivo
          </p>
          <Table>
            <THead>
              <TR>
                {preview.headers.map((h) => (
                  <TH key={h}>{h}</TH>
                ))}
              </TR>
            </THead>
            <TBody>
              {sample.map((row, i) => (
                <TR key={i}>
                  {preview.headers.map((h) => (
                    <TD key={h} className="whitespace-nowrap text-xs">
                      {row[h]}
                    </TD>
                  ))}
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </CardContent>
      <div className="flex justify-between gap-2 border-t p-4">
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Button>
        <Button onClick={onNext}>
          <ArrowRight className="h-4 w-4" /> Conferir lançamentos
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
//  Passo 3 — prévia das transações interpretadas
// ---------------------------------------------------------------------------

function StepReview({
  account,
  baseCurrency,
  rows,
  validCount,
  invalidCount,
  probableDuplicates,
  loading,
  onBack,
  onCommit,
}: {
  account: AccountOption | null;
  baseCurrency: string;
  rows: InterpretedRow[];
  validCount: number;
  invalidCount: number;
  probableDuplicates: number;
  loading: boolean;
  onBack: () => void;
  onCommit: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>3. Conferir lançamentos</CardTitle>
        <CardDescription>
          Revise como cada linha será interpretada na conta{" "}
          <strong>{account?.name}</strong>. Linhas inválidas serão ignoradas e
          possíveis duplicidades são destacadas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Lançamentos válidos" value={String(validCount)} accent="success" />
          <StatCard
            label="Possíveis duplicidades"
            value={String(probableDuplicates)}
            accent={probableDuplicates > 0 ? "warning" : "default"}
            hint="Mesma data e valor"
          />
          <StatCard
            label="Linhas ignoradas"
            value={String(invalidCount)}
            accent={invalidCount > 0 ? "destructive" : "default"}
            hint="Data/valor inválidos"
          />
        </div>

        <Table>
          <THead>
            <TR>
              <TH>#</TH>
              <TH>Data</TH>
              <TH>Descrição</TH>
              <TH>Tipo</TH>
              <TH className="text-right">Valor</TH>
              <TH>Situação</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => {
              const income = (r.amount ?? 0) > 0;
              return (
                <TR
                  key={r.index}
                  className={cn(
                    !r.valid && "opacity-50",
                    r.duplicate && "bg-warning/10",
                  )}
                >
                  <TD className="text-xs text-muted-foreground">{r.index + 1}</TD>
                  <TD className="whitespace-nowrap text-sm">
                    {r.date ? formatDate(r.date.toISOString()) : "—"}
                  </TD>
                  <TD className="max-w-[280px] truncate text-sm" title={r.description}>
                    {r.description || "—"}
                  </TD>
                  <TD>
                    {r.valid ? (
                      <Badge variant={income ? "success" : "destructive"}>
                        {income ? "Receita" : "Despesa"}
                      </Badge>
                    ) : (
                      "—"
                    )}
                  </TD>
                  <TD
                    className={cn(
                      "text-right font-medium tabular-nums",
                      income ? "text-success" : "text-destructive",
                    )}
                  >
                    {r.amount !== null
                      ? formatCurrency(Math.abs(r.amount), r.currency)
                      : "—"}
                  </TD>
                  <TD>
                    {!r.valid ? (
                      <span className="inline-flex items-center gap-1 text-xs text-destructive">
                        <AlertTriangle className="h-3.5 w-3.5" /> Inválida
                      </span>
                    ) : r.duplicate ? (
                      <span className="inline-flex items-center gap-1 text-xs text-warning">
                        <Copy className="h-3.5 w-3.5" /> Possível duplicata
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">OK</span>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
        {account && account.currency !== baseCurrency && (
          <p className="text-xs text-muted-foreground">
            Os valores em {account.currency} serão convertidos para a moeda base (
            {baseCurrency}) usando a taxa cadastrada na data do lançamento.
          </p>
        )}
      </CardContent>
      <div className="flex justify-between gap-2 border-t p-4">
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Button>
        <Button onClick={onCommit} disabled={loading || validCount === 0}>
          {loading ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />} Importar{" "}
          {validCount} lançamento(s)
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
//  Passo 4 — resultado
// ---------------------------------------------------------------------------

function StepResult({
  result,
  account,
  onRestart,
}: {
  result: CommitResult;
  account: AccountOption | null;
  onRestart: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>4. Importação concluída</CardTitle>
        <CardDescription>
          Extrato importado na conta <strong>{account?.name}</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label="Importadas"
            value={String(result.importedCount)}
            accent="success"
            icon={<CheckCircle2 className="h-4 w-4" />}
          />
          <StatCard
            label="Duplicadas (ignoradas)"
            value={String(result.duplicateCount)}
            accent={result.duplicateCount > 0 ? "warning" : "default"}
            icon={<Copy className="h-4 w-4" />}
          />
          <StatCard
            label="Linhas ignoradas"
            value={String(result.skippedCount)}
            accent={result.skippedCount > 0 ? "destructive" : "default"}
            icon={<AlertTriangle className="h-4 w-4" />}
          />
        </div>

        {result.errors.length > 0 && (
          <div className="rounded-md border border-destructive/20 bg-destructive/5 p-3">
            <p className="mb-2 text-sm font-medium text-destructive">
              Linhas não importadas
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {result.errors.map((e) => (
                <li key={e.row}>
                  Linha {e.row}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
      <div className="flex justify-end gap-2 border-t p-4">
        <Button variant="outline" onClick={onRestart}>
          <Upload className="h-4 w-4" /> Importar outro arquivo
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
//  Rodapé com exemplo de CSV
// ---------------------------------------------------------------------------

function CsvHelp() {
  return (
    <Card className="bg-muted/30">
      <CardContent className="space-y-2 p-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <FileText className="h-4 w-4 text-muted-foreground" /> Exemplo de CSV
        </p>
        <p className="text-xs text-muted-foreground">
          Aceita separador vírgula ou ponto e vírgula. Valores negativos viram despesas e
          positivos viram receitas. Datas em DD/MM/AAAA ou AAAA-MM-DD.
        </p>
        <pre className="overflow-x-auto rounded-md border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
          {CSV_EXAMPLE}
        </pre>
      </CardContent>
    </Card>
  );
}
