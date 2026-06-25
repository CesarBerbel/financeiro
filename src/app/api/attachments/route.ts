import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { handler, ok, created, fail, searchParams, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");
const MAX_SIZE = 20 * 1024 * 1024; // 20 MB

// GET /api/attachments?transactionId=...  → lista anexos do lançamento
export const GET = handler(async (req) => {
  const transactionId = searchParams(req).get("transactionId");
  if (!transactionId) return fail("transactionId é obrigatório", 400);

  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: { entityId: true },
  });
  if (!tx) throw new ApiError("Lançamento não encontrado", 404);
  await requireEntityAccess(tx.entityId);

  const attachments = await prisma.attachment.findMany({
    where: { transactionId },
    orderBy: { createdAt: "desc" },
  });
  return ok(attachments);
});

// POST /api/attachments  → multipart/form-data (entityId, transactionId?, file)
export const POST = handler(async (req) => {
  const form = await req.formData().catch(() => {
    throw new ApiError("Formulário inválido (esperado multipart/form-data)", 400);
  });

  const entityId = String(form.get("entityId") ?? "");
  if (!entityId) return fail("entityId é obrigatório", 400);
  const { user } = await requireEntityAccess(entityId, { write: true });

  const transactionIdRaw = form.get("transactionId");
  const transactionId =
    typeof transactionIdRaw === "string" && transactionIdRaw.trim()
      ? transactionIdRaw.trim()
      : null;

  if (transactionId) {
    const tx = await prisma.transaction.findUnique({
      where: { id: transactionId },
      select: { entityId: true },
    });
    if (!tx) throw new ApiError("Lançamento não encontrado", 404);
    if (tx.entityId !== entityId) throw new ApiError("Lançamento de outra entidade", 403);
  }

  const file = form.get("file");
  if (!file || typeof file === "string") return fail("Arquivo é obrigatório", 400);

  if (file.size === 0) return fail("Arquivo vazio", 400);
  if (file.size > MAX_SIZE) return fail("Arquivo excede 20 MB", 400);

  const originalName = file.name || "arquivo";
  const ext = path.extname(originalName);
  const fileName = `${randomUUID()}${ext}`;

  await mkdir(UPLOAD_DIR, { recursive: true });
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(UPLOAD_DIR, fileName), buffer);

  const attachment = await prisma.attachment.create({
    data: {
      entityId,
      transactionId,
      fileName,
      originalName,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      url: `/uploads/${fileName}`,
      uploadedById: user.id,
    },
  });

  await writeAudit({
    userId: user.id,
    entityId,
    action: "CREATE",
    targetType: "Attachment",
    targetId: attachment.id,
    summary: `Anexo "${originalName}" enviado`,
    after: { id: attachment.id, originalName, transactionId },
  });
  return created(attachment);
});
