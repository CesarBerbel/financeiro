import { handler, ok, parseBody, ApiError } from "@/lib/api";
import { contactSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

async function loadContact(id: string) {
  const contact = await prisma.contact.findUnique({ where: { id } });
  if (!contact) throw new ApiError("Contato não encontrado", 404);
  return contact;
}

export const GET = handler(async (_req, { params }) => {
  const contact = await loadContact(params.id);
  await requireEntityAccess(contact.entityId);
  return ok(contact);
});

export const PATCH = handler(async (req, { params }) => {
  const before = await loadContact(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });
  const data = await parseBody(req, contactSchema.partial());

  const email =
    data.email === undefined
      ? undefined
      : data.email && data.email !== ""
        ? data.email
        : null;

  const contact = await prisma.contact.update({
    where: { id: params.id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.type !== undefined && { type: data.type }),
      ...(data.taxId !== undefined && { taxId: data.taxId }),
      ...(email !== undefined && { email }),
      ...(data.phone !== undefined && { phone: data.phone }),
      ...(data.notes !== undefined && { notes: data.notes }),
    },
  });

  await writeAudit({
    userId: user.id,
    entityId: contact.entityId,
    action: "UPDATE",
    targetType: "Contact",
    targetId: contact.id,
    summary: `Contato ${contact.name} alterado`,
    before,
    after: contact,
  });
  return ok(contact);
});

// DELETE: desvincula de lançamentos (contactId = null) e exclui o contato.
export const DELETE = handler(async (_req, { params }) => {
  const contact = await loadContact(params.id);
  const { user } = await requireEntityAccess(contact.entityId, { write: true });

  await prisma.$transaction([
    prisma.transaction.updateMany({
      where: { contactId: contact.id },
      data: { contactId: null },
    }),
    prisma.recurringRule.updateMany({
      where: { contactId: contact.id },
      data: { contactId: null },
    }),
    prisma.installmentPlan.updateMany({
      where: { contactId: contact.id },
      data: { contactId: null },
    }),
    prisma.contact.delete({ where: { id: contact.id } }),
  ]);

  await writeAudit({
    userId: user.id,
    entityId: contact.entityId,
    action: "DELETE",
    targetType: "Contact",
    targetId: contact.id,
    summary: `Contato ${contact.name} excluído`,
    before: contact,
  });
  return ok({ deleted: true });
});
