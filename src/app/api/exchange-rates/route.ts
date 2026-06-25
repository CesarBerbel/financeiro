import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { exchangeRateSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

// Câmbio é global (não pertence a uma entidade) — exige apenas usuário autenticado.

// GET /api/exchange-rates?base=USD&quote=BRL&limit=50  → taxas recentes
// base/quote são opcionais; ordena por date desc (mais recentes primeiro).
export const GET = handler(async (req) => {
  const user = await getCurrentUser();
  if (!user) return fail("Não autenticado", 401);

  const sp = searchParams(req);
  const base = sp.get("base")?.trim().toUpperCase();
  const quote = sp.get("quote")?.trim().toUpperCase();
  const limitRaw = Number(sp.get("limit") ?? "100");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 500) : 100;

  const rates = await prisma.exchangeRate.findMany({
    where: {
      ...(base ? { baseCurrency: base } : {}),
      ...(quote ? { quoteCurrency: quote } : {}),
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: limit,
  });

  return ok(rates);
});

// POST /api/exchange-rates  → cadastra uma taxa.
// NUNCA sobrescreve taxa histórica: se já existir mesma (base,quote,date,source),
// retorna erro claro. Para corrigir, o usuário deve usar outra "source".
export const POST = handler(async (req) => {
  const user = await getCurrentUser();
  if (!user) return fail("Não autenticado", 401);

  const raw = await req.json().catch(() => ({}));
  const data = exchangeRateSchema.parse(raw);

  const baseCurrency = data.baseCurrency.toUpperCase();
  const quoteCurrency = data.quoteCurrency.toUpperCase();

  if (baseCurrency === quoteCurrency) {
    return fail("As moedas base e cotada devem ser diferentes", 400);
  }

  const existing = await prisma.exchangeRate.findUnique({
    where: {
      baseCurrency_quoteCurrency_date_source: {
        baseCurrency,
        quoteCurrency,
        date: data.date,
        source: data.source,
      },
    },
  });
  if (existing) {
    return fail(
      "Já existe uma taxa para este par/data/origem. Taxas históricas não são sobrescritas — use outra origem (ex.: MANUAL/AUTO/HISTORICAL) para registrar uma correção.",
      409,
    );
  }

  const rate = await prisma.exchangeRate.create({
    data: {
      baseCurrency,
      quoteCurrency,
      rate: data.rate,
      date: data.date,
      source: data.source,
    },
  });

  await writeAudit({
    userId: user.id,
    action: "CREATE",
    targetType: "ExchangeRate",
    targetId: rate.id,
    summary: `Taxa ${baseCurrency}/${quoteCurrency} = ${data.rate} (${data.source})`,
    after: rate,
  });

  return created(rate);
});
