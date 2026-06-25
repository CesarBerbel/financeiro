import { handler, ok, parseBody, ApiError } from "@/lib/api";
import { accountSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

async function loadAccount(id: string) {
  const account = await prisma.account.findUnique({ where: { id } });
  if (!account) throw new ApiError("Conta não encontrada", 404);
  return account;
}

export const GET = handler(async (_req, { params }) => {
  const account = await loadAccount(params.id);
  await requireEntityAccess(account.entityId);
  return ok(account);
});

export const PATCH = handler(async (req, { params }) => {
  const before = await loadAccount(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });
  const data = await parseBody(req, accountSchema.partial());

  const account = await prisma.account.update({
    where: { id: params.id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.institution !== undefined && { institution: data.institution }),
      ...(data.currency !== undefined && { currency: data.currency }),
      ...(data.initialBalance !== undefined && { initialBalance: data.initialBalance }),
      ...(data.ownership !== undefined && { ownership: data.ownership }),
      ...(data.country !== undefined && { country: data.country }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.creditLimit !== undefined && { creditLimit: data.creditLimit }),
      ...(data.closingDay !== undefined && { closingDay: data.closingDay }),
      ...(data.dueDay !== undefined && { dueDay: data.dueDay }),
      ...(data.notes !== undefined && { notes: data.notes }),
    },
  });

  await writeAudit({
    userId: user.id, entityId: account.entityId, action: "UPDATE",
    targetType: "Account", targetId: account.id, before, after: account,
  });
  return ok(account);
});

// DELETE: se houver lançamentos, arquiva (preserva histórico); senão exclui.
export const DELETE = handler(async (_req, { params }) => {
  const account = await loadAccount(params.id);
  const { user } = await requireEntityAccess(account.entityId, { write: true });

  const txCount = await prisma.transaction.count({
    where: { OR: [{ sourceAccountId: account.id }, { destAccountId: account.id }] },
  });

  if (txCount > 0) {
    const archived = await prisma.account.update({
      where: { id: params.id },
      data: { status: "ARCHIVED" },
    });
    await writeAudit({
      userId: user.id, entityId: account.entityId, action: "UPDATE",
      targetType: "Account", targetId: account.id,
      summary: `Conta ${account.name} arquivada (possui ${txCount} lançamentos)`,
    });
    return ok({ archived: true, account: archived });
  }

  await prisma.account.delete({ where: { id: params.id } });
  await writeAudit({
    userId: user.id, entityId: account.entityId, action: "DELETE",
    targetType: "Account", targetId: params.id, summary: `Conta ${account.name} excluída`, before: account,
  });
  return ok({ archived: false });
});
