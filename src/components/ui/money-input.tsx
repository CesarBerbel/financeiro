"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { currencyInfo } from "@/lib/constants";

// ---------------------------------------------------------------------------
//  Máscara monetária no estilo pt-BR ("centavos da direita"):
//  o usuário digita apenas dígitos e o valor é montado da direita p/ esquerda
//  (ex.: 1 2 3 4 5 6 -> 1.234,56). Casas decimais respeitam a moeda.
//
//  - Mostra um input de texto mascarado (visível) E um <input type="hidden">
//    com o valor numérico em ponto-decimal (ex.: "1234.56") usando `name`,
//    para continuar funcionando com formulários baseados em FormData.
//  - Também suporta uso controlado via `value` + `onValueChange(raw)` onde
//    `raw` é a string numérica ("" quando vazio).
// ---------------------------------------------------------------------------

function digitsFromValue(v: number | string | null | undefined, dec: number): string {
  if (v === "" || v === null || v === undefined) return "";
  const n = typeof v === "string" ? Number(v) : v;
  if (!Number.isFinite(n)) return "";
  const cents = Math.round(Math.abs(n) * 10 ** dec);
  return String(cents);
}

function numberFromDigits(digits: string, dec: number): number {
  if (!digits) return 0;
  return Number(digits) / 10 ** dec;
}

function formatDigits(digits: string, dec: number): { display: string; raw: string } {
  if (!digits) return { display: "", raw: "" };
  const padded = digits.padStart(dec + 1, "0");
  const cut = padded.length - dec;
  const intPart = padded.slice(0, cut).replace(/^0+(?=\d)/, "");
  const fracPart = dec > 0 ? padded.slice(cut) : "";
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const display = dec > 0 ? `${grouped},${fracPart}` : grouped;
  const raw = dec > 0 ? `${intPart}.${fracPart}` : intPart;
  return { display, raw };
}

export interface MoneyInputProps {
  name?: string;
  /** Valor numérico inicial (não-controlado) ou controlado quando usado com onValueChange. */
  value?: number | string;
  defaultValue?: number | string;
  /** Notifica o valor numérico em ponto-decimal ("" quando vazio). */
  onValueChange?: (raw: string) => void;
  /** Moeda — define símbolo exibido e casas decimais. */
  currency?: string;
  /** Sobrescreve as casas decimais. */
  decimals?: number;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  { name, value, defaultValue, onValueChange, currency, decimals, id, required, disabled, placeholder, className },
  ref,
) {
  const dec = decimals ?? (currency ? currencyInfo(currency).decimals : 2);
  const symbol = currency ? currencyInfo(currency).symbol : null;

  const controlled = value !== undefined;
  const [digits, setDigits] = React.useState<string>(() =>
    digitsFromValue(controlled ? value : defaultValue, dec),
  );

  // Reformatar quando as casas decimais mudam (troca de moeda) preservando o valor.
  const prevDec = React.useRef(dec);
  React.useEffect(() => {
    if (prevDec.current !== dec) {
      const num = numberFromDigits(digits, prevDec.current);
      setDigits(digitsFromValue(num, dec));
      prevDec.current = dec;
    }
  }, [dec, digits]);

  // Sincroniza valor externo no modo controlado.
  React.useEffect(() => {
    if (!controlled) return;
    const incoming = digitsFromValue(value, dec);
    if (numberFromDigits(incoming, dec) !== numberFromDigits(digits, dec)) {
      setDigits(incoming);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const { display, raw } = formatDigits(digits, dec);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    setDigits(next);
    onValueChange?.(formatDigits(next, dec).raw);
  }

  return (
    <div className="relative">
      {symbol && (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
          {symbol}
        </span>
      )}
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={required}
        disabled={disabled}
        placeholder={placeholder ?? (dec > 0 ? "0,00" : "0")}
        value={display}
        onChange={handleChange}
        className={cn(
          "flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-right text-sm tabular-nums ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50",
          symbol && "pl-10",
          className,
        )}
      />
      {name && <input type="hidden" name={name} value={raw} />}
    </div>
  );
});
