// Registro de auditoria. Toda alteração relevante deve chamar writeAudit().
import { prisma } from "./db";
import type { AuditAction } from "./constants";

interface AuditInput {
  userId?: string | null;
  entityId?: string | null;
  action: AuditAction;
  targetType: string;
  targetId: string;
  summary?: string;
  before?: unknown;
  after?: unknown;
}

/** Serializa com segurança (Decimal -> string, Date -> ISO). */
function serialize(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  try {
    return JSON.stringify(value, (_k, v) => {
      if (v && typeof v === "object" && typeof (v as any).toFixed === "function" && "d" in (v as any)) {
        // Prisma.Decimal
        return (v as any).toString();
      }
      return v;
    });
  } catch {
    return undefined;
  }
}

export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        entityId: input.entityId ?? null,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        summary: input.summary,
        before: serialize(input.before),
        after: serialize(input.after),
      },
    });
  } catch (err) {
    // Auditoria nunca deve quebrar a operação principal.
    console.error("[audit] falha ao registrar:", err);
  }
}
