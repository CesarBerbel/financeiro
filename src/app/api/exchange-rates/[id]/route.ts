import { handler, ok, fail, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

// DELETE /api/exchange-rates/:id  → remove uma taxa manual.
// Câmbio é global — exige apenas usuário autenticado.
export const DELETE = handler(async (_req, { params }) => {
  const user = await getCurrentUser();
  if (!user) return fail("Não autenticado", 401);

  const rate = await prisma.exchangeRate.findUnique({ where: { id: params.id } });
  if (!rate) throw new ApiError("Taxa não encontrada", 404);

  await prisma.exchangeRate.delete({ where: { id: params.id } });

  await writeAudit({
    userId: user.id,
    action: "DELETE",
    targetType: "ExchangeRate",
    targetId: params.id,
    summary: `Taxa ${rate.baseCurrency}/${rate.quoteCurrency} (${rate.source}) removida`,
    before: rate,
  });

  return ok({ ok: true });
});
