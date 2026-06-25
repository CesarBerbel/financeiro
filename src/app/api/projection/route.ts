import { z } from "zod";
import { handler, ok, fail, searchParams } from "@/lib/api";
import { requireEntityAccess } from "@/lib/access";
import { ensureGeneratedForEntity } from "@/lib/recurrence";
import { buildProjection, type Granularity } from "@/lib/projection";
import { addMonthsUtc, parseDateInput, startOfUtcDay } from "@/lib/utils";

const GRANULARITIES: Granularity[] = ["daily", "weekly", "monthly"];

function parseGranularity(value: string | null): Granularity {
  return value && (GRANULARITIES as string[]).includes(value)
    ? (value as Granularity)
    : "monthly";
}

const scenarioSchema = z.object({
  entityId: z.string().min(1),
  granularity: z.enum(["daily", "weekly", "monthly"]).optional(),
  accountId: z.string().min(1).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  scenario: z
    .array(
      z.object({
        date: z.string().min(1),
        amount: z.coerce.number(),
        label: z.string().optional(),
      }),
    )
    .default([]),
});

// GET /api/projection?entityId=...&granularity=...&accountId=...&from=...&to=...
// Materializa previstos (12 meses) e retorna a projeção de saldo.
export const GET = handler(async (req) => {
  const sp = searchParams(req);
  const entityId = sp.get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const granularity = parseGranularity(sp.get("granularity"));
  const accountId = sp.get("accountId") || undefined;
  const fromStr = sp.get("from");
  const toStr = sp.get("to");
  const from = fromStr ? parseDateInput(fromStr) : undefined;
  const to = toStr ? parseDateInput(toStr) : undefined;

  const horizon = to ?? addMonthsUtc(startOfUtcDay(new Date()), 12);
  await ensureGeneratedForEntity(entityId, horizon);

  const result = await buildProjection({ entityId, granularity, accountId, from, to });
  return ok(result);
});

// POST /api/projection  → projeção com cenário simulado (ajustes hipotéticos)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  await requireEntityAccess(entityId);
  const data = scenarioSchema.parse(raw);

  const from = data.from ? parseDateInput(data.from) : undefined;
  const to = data.to ? parseDateInput(data.to) : undefined;

  const horizon = to ?? addMonthsUtc(startOfUtcDay(new Date()), 12);
  await ensureGeneratedForEntity(entityId, horizon);

  const result = await buildProjection({
    entityId,
    granularity: data.granularity ?? "monthly",
    accountId: data.accountId,
    from,
    to,
    scenario: data.scenario,
  });
  return ok(result);
});
