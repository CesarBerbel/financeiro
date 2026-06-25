// Resolução de taxas de câmbio e conversão para a moeda base da entidade.
import { prisma } from "./db";
import { D, mul, roundCurrency, type Decimal } from "./money";

/**
 * Encontra a taxa mais adequada para converter `base` -> `quote` numa data.
 * Estratégia: taxa direta mais recente até a data; senão o inverso da taxa
 * `quote` -> `base`; senão null. Taxas históricas nunca são alteradas.
 */
export async function resolveRate(
  base: string,
  quote: string,
  onDate?: Date,
): Promise<Decimal | null> {
  if (base === quote) return D(1);
  const dateFilter = onDate ? { lte: onDate } : undefined;

  const direct = await prisma.exchangeRate.findFirst({
    where: { baseCurrency: base, quoteCurrency: quote, date: dateFilter },
    orderBy: { date: "desc" },
  });
  if (direct) return D(direct.rate);

  const inverse = await prisma.exchangeRate.findFirst({
    where: { baseCurrency: quote, quoteCurrency: base, date: dateFilter },
    orderBy: { date: "desc" },
  });
  if (inverse && !D(inverse.rate).isZero()) {
    return D(1).dividedBy(D(inverse.rate));
  }
  return null;
}

export interface ConversionResult {
  converted: Decimal; // valor na moeda de destino
  rate: Decimal; // taxa aplicada (1 se mesma moeda; 1 como fallback quando não há taxa)
  rateFound: boolean; // false quando usamos 1:1 por falta de taxa cadastrada
}

/**
 * Converte um valor de `fromCurrency` para `toCurrency`.
 * Se não houver taxa cadastrada, assume 1:1 e sinaliza rateFound=false
 * (para que a UI possa alertar o usuário a cadastrar a taxa).
 */
export async function convertAmount(
  amount: Decimal | number | string,
  fromCurrency: string,
  toCurrency: string,
  onDate?: Date,
): Promise<ConversionResult> {
  if (fromCurrency === toCurrency) {
    return { converted: roundCurrency(amount, toCurrency), rate: D(1), rateFound: true };
  }
  const rate = await resolveRate(fromCurrency, toCurrency, onDate);
  if (rate === null) {
    return { converted: roundCurrency(amount, toCurrency), rate: D(1), rateFound: false };
  }
  return {
    converted: roundCurrency(mul(amount, rate), toCurrency),
    rate,
    rateFound: true,
  };
}
