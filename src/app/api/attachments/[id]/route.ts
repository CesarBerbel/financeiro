import { unlink } from "node:fs/promises";
import path from "node:path";
import { handler, ok, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

// DELETE /api/attachments/:id  → remove o registro (e tenta remover o arquivo)
export const DELETE = handler(async (_req, { params }) => {
  const attachment = await prisma.attachment.findUnique({ where: { id: params.id } });
  if (!attachment) throw new ApiError("Anexo não encontrado", 404);
  const { user } = await requireEntityAccess(attachment.entityId, { write: true });

  await prisma.attachment.delete({ where: { id: params.id } });

  // Remoção do arquivo em disco é best-effort (não quebra a operação).
  try {
    await unlink(path.join(UPLOAD_DIR, attachment.fileName));
  } catch {
    /* arquivo já ausente */
  }

  await writeAudit({
    userId: user.id,
    entityId: attachment.entityId,
    action: "DELETE",
    targetType: "Attachment",
    targetId: attachment.id,
    summary: `Anexo "${attachment.originalName}" removido`,
    before: { id: attachment.id, originalName: attachment.originalName },
  });
  return ok({ deleted: true });
});
