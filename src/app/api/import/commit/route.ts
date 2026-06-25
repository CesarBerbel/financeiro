import { z } from "zod";
import { handler, created, fail, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { D, roundCurrency } from "@/lib/money";
import { convertAmount } from "@/lib/fx";
import { utcDate } from "@/lib/utils";
import type { Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
//  Parsing de valores e datas do extrato.
// ---------------------------------------------------------------------------

/**
 * Interpreta um valor monetário em texto, aceitando formatos pt-BR e en-US:
 *  "1.234,56" / "1234,56" / "1,234.56" / "1234.56" / "-50,00" / "(50,00)".
 * Retorna número (positivo=receita, negativo=despesa) ou null se inválido.
 */
function parseAmount(input: string): number | null {
  if (input === undefined || input === null) return null;
  let s = String(input).trim();
  if (s === "") return null;

  // Parênteses indicam valor negativo (contabilidade): (50,00) -> -50,00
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

  // Remove símbolos de moeda e espaços (incl. NBSP).
  s = s.replace(/[^0-9.,]/g, "");
  if (s === "") return null;

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    // O separador decimal é o que aparece por último.
    if (lastComma > lastDot) {
      // pt-BR: "." milhar, "," decimal
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      // en-US: "," milhar, "." decimal
      s = s.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    // Apenas vírgula: trata como decimal pt-BR.
    s = s.replace(/\./g, "").replace(",", ".");
  }
  // Apenas ponto (ou nenhum separador): já está em formato numérico.

  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

/**
 * Interpreta uma data aceitando "DD/MM/YYYY", "DD-MM-YYYY" e "YYYY-MM-DD"
 * (também "DD/MM/YY"). Retorna Date UTC à meia-noite ou null.
 */
function parseDate(input: string): Date | null {
  if (!input) return null;
  const s = String(input).trim();
  if (s === "") return null;

  // YYYY-MM-DD ou YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return utcDate(y, mo, d);
    return null;
  }

  // DD/MM/YYYY ou DD-MM-YYYY (e variações com ano de 2 dígitos)
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return utcDate(y, mo, d);
    return null;
  }

  return null;
}

// ---------------------------------------------------------------------------
//  Schema do corpo da requisição.
// ---------------------------------------------------------------------------

const commitSchema = z.object({
  entityId: z.string().min(1),
  accountId: z.string().min(1, "Selecione a conta de destino."),
  mapping: z.object({
    date: z.string().min(1, "Mapeie a coluna de data."),
    description: z.string().min(1, "Mapeie a coluna de descrição."),
    amount: z.string().min(1, "Mapeie a coluna de valor."),
    currency: z.string().optional(),
    externalId: z.string().optional(),
  }),
  rows: z.array(z.record(z.string())).min(1, "Nenhuma linha para importar."),
  fileName: z.string().optional(),
});

// POST /api/import/commit  → cria o lote e os lançamentos
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const parsed = commitSchema.parse(raw);
  const { entityId, accountId, mapping, rows } = parsed;

  const { user } = await requireEntityAccess(entityId, { write: true });

  // Garante que a conta pertence à entidade.
  const account = await prisma.account.findUnique({ where: { id: accountId } });
  if (!account || account.entityId !== entityId) {
    throw new ApiError("Conta inválida para esta entidade.", 400);
  }

  const entity = await prisma.entity.findUnique({ where: { id: entityId } });
  if (!entity) throw new ApiError("Entidade não encontrada.", 404);

  const base = entity.baseCurrency;
  const fileName = parsed.fileName?.trim() || "extrato.csv";

  // Cria o lote como PENDING; será atualizado para DONE ao final.
  const batch = await prisma.importBatch.create({
    data: {
      entityId,
      accountId,
      source: "CSV",
      fileName,
      rowCount: rows.length,
      status: "RECONCILING",
      importedById: user.id,
    },
  });

  let importedCount = 0;
  let duplicateCount = 0;
  let skippedCount = 0;
  const errors: { row: number; message: string }[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rawDate = r[mapping.date] ?? "";
    const description = (r[mapping.description] ?? "").trim();
    const rawAmount = r[mapping.amount] ?? "";
    const currency =
      (mapping.currency ? (r[mapping.currency] ?? "").trim() : "") || account.currency;
    const externalId = mapping.externalId
      ? (r[mapping.externalId] ?? "").trim() || null
      : null;

    const date = parseDate(rawDate);
    const amount = parseAmount(rawAmount);

    if (!date || amount === null || amount === 0 || description === "") {
      skippedCount++;
      errors.push({
        row: i + 1,
        message: !date
          ? "Data inválida"
          : amount === null || amount === 0
            ? "Valor inválido"
            : "Descrição vazia",
      });
      continue;
    }

    const isIncome = amount > 0;
    const absDec = roundCurrency(Math.abs(amount), currency);

    // Detecção de duplicidade: mesma conta + mesmo valor + mesma data.
    // O valor sai/entra na conta selecionada; checamos os dois lados.
    const existing = await prisma.transaction.findFirst({
      where: {
        entityId,
        competenceDate: date,
        originalAmount: absDec,
        OR: [{ sourceAccountId: accountId }, { destAccountId: accountId }],
      },
    });

    if (existing) {
      duplicateCount++;
      continue;
    }

    const conv = await convertAmount(absDec, currency, base, date);

    const data: Prisma.TransactionCreateInput = {
      entity: { connect: { id: entityId } },
      type: isIncome ? "INCOME" : "EXPENSE",
      description,
      status: "CONFIRMED",
      competenceDate: date,
      dueDate: date,
      paymentDate: date,
      originalAmount: absDec,
      originalCurrency: currency,
      convertedAmount: conv.converted,
      convertedCurrency: base,
      exchangeRate: conv.rate,
      importBatch: { connect: { id: batch.id } },
      externalId,
      createdBy: { connect: { id: user.id } },
    };

    if (isIncome) {
      data.destAccount = { connect: { id: accountId } };
    } else {
      data.sourceAccount = { connect: { id: accountId } };
    }

    await prisma.transaction.create({ data });
    importedCount++;
  }

  const updatedBatch = await prisma.importBatch.update({
    where: { id: batch.id },
    data: {
      rowCount: rows.length,
      importedCount,
      duplicateCount,
      status: "DONE",
    },
  });

  await writeAudit({
    userId: user.id,
    entityId,
    action: "IMPORT",
    targetType: "ImportBatch",
    targetId: batch.id,
    summary: `Importação CSV "${fileName}" na conta ${account.name}: ${importedCount} importadas, ${duplicateCount} duplicadas, ${skippedCount} ignoradas`,
    after: updatedBatch,
  });

  return created({
    batchId: batch.id,
    rowCount: rows.length,
    importedCount,
    duplicateCount,
    skippedCount,
    errors: errors.slice(0, 50),
  });
});
