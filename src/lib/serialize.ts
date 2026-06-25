// Converte objetos do Prisma (com Decimal e Date) em estruturas serializáveis
// para passar de Server Components a Client Components com segurança.
import { Prisma } from "@prisma/client";

export type Plain<T> = T extends Prisma.Decimal
  ? number
  : T extends Date
    ? string
    : T extends Array<infer U>
      ? Plain<U>[]
      : T extends object
        ? { [K in keyof T]: Plain<T[K]> }
        : T;

export function serialize<T>(value: T): Plain<T> {
  if (value === null || value === undefined) return value as Plain<T>;
  if (value instanceof Prisma.Decimal) return value.toNumber() as Plain<T>;
  if (value instanceof Date) return value.toISOString() as Plain<T>;
  if (Array.isArray(value)) return value.map((v) => serialize(v)) as Plain<T>;
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = serialize(v);
    }
    return out as Plain<T>;
  }
  return value as Plain<T>;
}
