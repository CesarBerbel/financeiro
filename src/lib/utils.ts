// Utilitários client-safe (datas e classes). Não importa Prisma.
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// ---------------------------------------------------------------------------
//  Datas — trabalhamos sempre em UTC à meia-noite para "datas puras".
// ---------------------------------------------------------------------------

/** Cria uma Date em UTC à meia-noite a partir de ano/mês(1-12)/dia. */
export function utcDate(year: number, month1to12: number, day: number): Date {
  return new Date(Date.UTC(year, month1to12 - 1, day, 0, 0, 0, 0));
}

/** Normaliza uma data para meia-noite UTC (descarta hora). */
export function startOfUtcDay(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0),
  );
}

/** "2026-06-16" (input type=date) -> Date UTC à meia-noite. */
export function parseDateInput(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return utcDate(y, m, d);
}

/** Date -> "YYYY-MM-DD" (para input type=date e chaves). */
export function toDateInput(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toISOString().slice(0, 10);
}

/** Date -> "YYYY-MM" */
export function monthKey(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toISOString().slice(0, 7);
}

export function addDaysUtc(d: Date, days: number): Date {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + days);
  return r;
}

export function addMonthsUtc(d: Date, months: number): Date {
  const r = new Date(d);
  const targetMonth = r.getUTCMonth() + months;
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(targetMonth);
  // Preserva o último dia do mês quando o dia original não existe no destino.
  const lastDay = new Date(
    Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0),
  ).getUTCDate();
  r.setUTCDate(Math.min(day, lastDay));
  return r;
}

export function startOfMonthUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export function endOfMonthUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
}

export function isWeekend(d: Date): boolean {
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}

export function daysBetween(a: Date, b: Date): number {
  const ms = startOfUtcDay(b).getTime() - startOfUtcDay(a).getTime();
  return Math.round(ms / 86_400_000);
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Token aleatório seguro (usado em sessões). */
export function randomToken(bytes = 32): string {
  // Disponível em Node 19+ e no Edge runtime.
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
