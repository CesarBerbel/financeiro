import { handler, ok, fail, searchParams } from "@/lib/api";
import { requireEntityAccess } from "@/lib/access";
import {
  resolvePeriod,
  normalizeTab,
  getCashflow,
  getPlanActual,
  getExpensesByCategory,
  getIncomeBySource,
  getDre,
  getCurrencyReport,
} from "@/app/(app)/reports/_data";

// GET /api/reports?entityId=...&tab=...&from=YYYY-MM-DD&to=YYYY-MM-DD
// Exporta os dados de um relatório em JSON (já serializados em number).
export const GET = handler(async (req) => {
  const sp = searchParams(req);
  const entityId = sp.get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const tab = normalizeTab(sp.get("tab") ?? undefined);
  const period = resolvePeriod(sp.get("from") ?? undefined, sp.get("to") ?? undefined);

  const meta = {
    entityId,
    tab,
    from: period.fromInput,
    to: period.toInput,
  };

  switch (tab) {
    case "fluxo":
      return ok({ ...meta, report: await getCashflow(entityId, period) });
    case "previsto-realizado":
      return ok({ ...meta, report: await getPlanActual(entityId, period) });
    case "categorias":
      return ok({ ...meta, report: await getExpensesByCategory(entityId, period) });
    case "fontes":
      return ok({ ...meta, report: await getIncomeBySource(entityId, period) });
    case "dre":
      return ok({ ...meta, report: await getDre(entityId, period) });
    case "moedas":
      return ok({ ...meta, report: await getCurrencyReport(entityId, period) });
    default:
      return fail("Aba de relatório desconhecida", 400);
  }
});
