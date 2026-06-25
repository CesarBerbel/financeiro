import { z } from "zod";
import { handler, ok, fail } from "@/lib/api";
import { requireEntityAccess } from "@/lib/access";

// ---------------------------------------------------------------------------
//  Parser de CSV manual (sem libs externas).
//  - Detecta o separador (vírgula ou ponto e vírgula) pela primeira linha.
//  - Primeira linha = cabeçalho.
//  - Trata aspas duplas básicas (incl. separador/quebra de linha entre aspas
//    e aspas escapadas "" dentro do campo).
// ---------------------------------------------------------------------------

/** Detecta o separador mais provável olhando a primeira linha "lógica". */
function detectDelimiter(text: string): "," | ";" {
  // Considera apenas a primeira linha física (suficiente para o cabeçalho).
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  let inQuotes = false;
  let commas = 0;
  let semis = 0;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && ch === ",") {
      commas++;
    } else if (!inQuotes && ch === ";") {
      semis++;
    }
  }
  return semis > commas ? ";" : ",";
}

/** Faz o parse completo do texto CSV em uma matriz de strings. */
function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };

  while (i < n) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delimiter) {
      pushField();
      i++;
      continue;
    }
    if (ch === "\r") {
      // Trata \r\n e \r isolado.
      if (text[i + 1] === "\n") i++;
      pushRow();
      i++;
      continue;
    }
    if (ch === "\n") {
      pushRow();
      i++;
      continue;
    }
    field += ch;
    i++;
  }

  // Último campo/linha (se o arquivo não terminar em quebra de linha).
  if (field.length > 0 || row.length > 0) {
    pushRow();
  }

  return rows;
}

const previewSchema = z.object({
  entityId: z.string().min(1),
  csv: z.string().min(1, "Cole ou envie um arquivo CSV."),
});

// POST /api/import/preview  → analisa o CSV e devolve cabeçalho + linhas
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const { entityId, csv } = previewSchema.parse(raw);
  await requireEntityAccess(entityId);

  const delimiter = detectDelimiter(csv);
  // Remove BOM eventual no início do arquivo.
  const clean = csv.replace(/^﻿/, "");
  const matrix = parseCsv(clean, delimiter).filter(
    (r) => r.length > 0 && r.some((c) => c.trim() !== ""),
  );

  if (matrix.length === 0) {
    return fail("CSV vazio ou sem dados.", 400);
  }

  const headerRow = matrix[0].map((h, idx) => {
    const name = h.trim();
    return name === "" ? `Coluna ${idx + 1}` : name;
  });

  const dataRows = matrix.slice(1);
  const rows = dataRows.map((cells) => {
    const obj: Record<string, string> = {};
    headerRow.forEach((header, idx) => {
      obj[header] = (cells[idx] ?? "").trim();
    });
    return obj;
  });

  return ok({
    headers: headerRow,
    rows,
    rowCount: rows.length,
    delimiter,
  });
});
