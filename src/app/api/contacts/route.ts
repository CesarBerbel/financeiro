import { z } from "zod";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { contactSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

// GET /api/contacts?entityId=...  → contatos da entidade com nº de transações
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const contacts = await prisma.contact.findMany({
    where: { entityId },
    orderBy: [{ name: "asc" }],
    include: { _count: { select: { transactions: true } } },
  });
  return ok(contacts);
});

// POST /api/contacts  → cria contato (entityId no corpo)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = contactSchema.parse(raw);

  const email = data.email && data.email !== "" ? data.email : null;

  const contact = await prisma.contact.create({
    data: {
      entityId,
      name: data.name,
      type: data.type,
      taxId: data.taxId ?? null,
      email,
      phone: data.phone ?? null,
      notes: data.notes ?? null,
    },
  });

  await writeAudit({
    userId: user.id,
    entityId,
    action: "CREATE",
    targetType: "Contact",
    targetId: contact.id,
    summary: `Contato ${contact.name} criado`,
    after: contact,
  });
  return created(contact);
});
