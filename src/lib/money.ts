// Matemática monetária exata usando Prisma.Decimal (decimal.js).
// Uso EXCLUSIVO no servidor (importa @prisma/client).
import { Prisma } from "@prisma/client";
import { currencyInfo } from "./constants";

export type Decimal = Prisma.Decimal;
export const Dec = Prisma.Decimal;

type Numericish = number | string | Prisma.Decimal | null | undefined;

/** Converte qualquer valor para Decimal (null/undefined -> 0). */
export function D(value: Numericish): Prisma.Decimal {
  if (value === null || value === undefined || value === "") return new Dec(0);
  return new Dec(value as Prisma.Decimal.Value);
}

export function add(...values: Numericish[]): Prisma.Decimal {
  return values.reduce<Prisma.Decimal>((acc, v) => acc.plus(D(v)), new Dec(0));
}

export function sub(a: Numericish, b: Numericish): Prisma.Decimal {
  return D(a).minus(D(b));
}

export function mul(a: Numericish, b: Numericish): Prisma.Decimal {
  return D(a).times(D(b));
}

export function div(a: Numericish, b: Numericish): Prisma.Decimal {
  const divisor = D(b);
  if (divisor.isZero()) return new Dec(0);
  return D(a).dividedBy(divisor);
}

export function sumBy<T>(items: T[], pick: (item: T) => Numericish): Prisma.Decimal {
  return items.reduce<Prisma.Decimal>((acc, it) => acc.plus(D(pick(it))), new Dec(0));
}

/** Arredonda para as casas decimais da moeda (padrão HALF_UP). */
export function roundCurrency(value: Numericish, code = "BRL"): Prisma.Decimal {
  const decimals = currencyInfo(code).decimals;
  return D(value).toDecimalPlaces(decimals, Dec.ROUND_HALF_UP);
}

/**
 * Converte um valor entre moedas usando uma taxa (1 from = rate to).
 * Retorna Decimal arredondado na moeda de destino.
 */
export function convert(
  amount: Numericish,
  rate: Numericish,
  toCurrency = "BRL",
): Prisma.Decimal {
  return roundCurrency(mul(amount, rate), toCurrency);
}

export function isNegative(v: Numericish): boolean {
  return D(v).isNegative();
}

export function isZero(v: Numericish): boolean {
  return D(v).isZero();
}

export function gt(a: Numericish, b: Numericish): boolean {
  return D(a).greaterThan(D(b));
}

/** Decimal -> number (para serializar ao cliente / gráficos). */
export function toNumber(v: Numericish): number {
  return D(v).toNumber();
}

/**
 * Divide um total em N parcelas inteiras na moeda, ajustando a última parcela
 * para que a soma feche exatamente com o total (evita centavos perdidos).
 */
export function splitInstallments(
  total: Numericish,
  count: number,
  code = "BRL",
): Prisma.Decimal[] {
  if (count <= 0) return [];
  const totalDec = D(total);
  const base = roundCurrency(div(totalDec, count), code);
  const parts: Prisma.Decimal[] = [];
  let accumulated = new Dec(0);
  for (let i = 0; i < count - 1; i++) {
    parts.push(base);
    accumulated = accumulated.plus(base);
  }
  parts.push(roundCurrency(totalDec.minus(accumulated), code));
  return parts;
}
