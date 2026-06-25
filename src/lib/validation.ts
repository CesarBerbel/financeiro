// Schemas de validação (zod) compartilhados entre API e formulários.
import { z } from "zod";

// Aceita number ou string numérica; normaliza para string (preserva precisão p/ Decimal).
const decimalString = z
  .union([z.number(), z.string()])
  .transform((v) => String(v))
  .refine((v) => v.trim() !== "" && !Number.isNaN(Number(v)), {
    message: "Valor numérico inválido",
  });

const optionalDecimal = decimalString.optional().nullable();

// "YYYY-MM-DD" -> Date UTC; também aceita ISO completo.
const dateString = z
  .string()
  .min(1, "Data obrigatória")
  .transform((v) => {
    const d = v.length === 10 ? new Date(`${v}T00:00:00.000Z`) : new Date(v);
    return d;
  })
  .refine((d) => !Number.isNaN(d.getTime()), { message: "Data inválida" });

const optionalDate = z
  .string()
  .optional()
  .nullable()
  .transform((v) => {
    if (!v) return null;
    const d = v.length === 10 ? new Date(`${v}T00:00:00.000Z`) : new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  });

const cuid = z.string().min(1);
const optionalId = z.string().min(1).optional().nullable();

// --- Auth ---
export const registerSchema = z.object({
  name: z.string().min(2, "Nome muito curto"),
  email: z.string().email("E-mail inválido"),
  password: z.string().min(6, "Senha deve ter ao menos 6 caracteres"),
});

export const loginSchema = z.object({
  email: z.string().email("E-mail inválido"),
  password: z.string().min(1, "Informe a senha"),
});

// --- Entity ---
export const entitySchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  type: z.enum(["PF", "PJ"]),
  taxIdType: z.enum(["CPF", "CNPJ", "NIF", "EIN", "VAT", "OTHER"]).optional().nullable(),
  taxId: z.string().optional().nullable(),
  baseCurrency: z.string().min(2).default("BRL"),
  country: z.string().min(1).default("BR"),
  color: z.string().optional().default("#2563eb"),
  notes: z.string().optional().nullable(),
});

// --- Account ---
export const accountSchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  type: z.enum([
    "CHECKING", "SAVINGS", "CASH", "CREDIT_CARD", "PREPAID_CARD",
    "DIGITAL", "INTERNATIONAL", "INVESTMENT", "CRYPTO",
  ]),
  institution: z.string().optional().nullable(),
  currency: z.string().min(2).default("BRL"),
  initialBalance: decimalString.default("0"),
  ownership: z.enum(["PF", "PJ"]).default("PF"),
  country: z.string().min(1).default("BR"),
  status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).default("ACTIVE"),
  creditLimit: optionalDecimal,
  closingDay: z.coerce.number().int().min(1).max(31).optional().nullable(),
  dueDay: z.coerce.number().int().min(1).max(31).optional().nullable(),
  notes: z.string().optional().nullable(),
});

// --- Transaction ---
export const transactionTypeEnum = z.enum([
  "INCOME", "EXPENSE", "TRANSFER", "FX_CONVERSION", "INVOICE_PAYMENT",
  "REVERSAL", "REFUND", "BALANCE_ADJUSTMENT", "CAPITAL_CONTRIBUTION",
  "PARTNER_WITHDRAWAL", "PROFIT_DISTRIBUTION", "PRO_LABORE", "INTERCOMPANY_LOAN",
]);

export const transactionStatusEnum = z.enum([
  "PLANNED", "CONFIRMED", "RECONCILED", "CANCELED", "OVERDUE",
]);

export const transactionSchema = z.object({
  type: transactionTypeEnum,
  description: z.string().min(1, "Descrição obrigatória"),
  status: transactionStatusEnum.default("CONFIRMED"),
  transferKind: z
    .enum(["CONTRIBUTION", "LOAN", "WITHDRAWAL", "PRO_LABORE", "REIMBURSEMENT", "PROFIT_DISTRIBUTION"])
    .optional()
    .nullable(),
  sourceAccountId: optionalId,
  destAccountId: optionalId,
  categoryId: optionalId,
  costCenterId: optionalId,
  projectId: optionalId,
  contactId: optionalId,
  competenceDate: dateString,
  dueDate: optionalDate,
  paymentDate: optionalDate,
  originalAmount: decimalString,
  originalCurrency: z.string().min(2).default("BRL"),
  destAmount: optionalDecimal,
  destCurrency: z.string().optional().nullable(),
  exchangeRate: optionalDecimal,
  fees: decimalString.default("0"),
  taxes: decimalString.default("0"),
  spread: decimalString.default("0"),
  notes: z.string().optional().nullable(),
  tagIds: z.array(z.string()).optional().default([]),
  invoiceId: optionalId,
});

// --- RecurringRule ---
export const recurringRuleSchema = z.object({
  description: z.string().min(1, "Descrição obrigatória"),
  type: z.enum(["INCOME", "EXPENSE", "TRANSFER", "FX_CONVERSION"]),
  amountType: z.enum(["FIXED", "VARIABLE", "ESTIMATED"]).default("FIXED"),
  amount: optionalDecimal,
  currency: z.string().min(2).default("BRL"),
  sourceAccountId: optionalId,
  destAccountId: optionalId,
  categoryId: optionalId,
  costCenterId: optionalId,
  projectId: optionalId,
  contactId: optionalId,
  frequency: z.enum([
    "DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY", "BIMONTHLY",
    "QUARTERLY", "SEMIANNUAL", "ANNUAL", "CUSTOM",
  ]),
  interval: z.coerce.number().int().min(1).default(1),
  startDate: dateString,
  endDate: optionalDate,
  dueDay: z.coerce.number().int().min(1).max(31).optional().nullable(),
  weekendRule: z.enum(["NONE", "PREVIOUS_BUSINESS_DAY", "NEXT_BUSINESS_DAY"]).default("NONE"),
  installmentsCount: z.coerce.number().int().min(1).optional().nullable(),
  reminderDaysBefore: z.coerce.number().int().min(0).optional().nullable(),
  status: z.enum(["ACTIVE", "PAUSED", "ENDED"]).default("ACTIVE"),
  notes: z.string().optional().nullable(),
});

// --- InstallmentPlan ---
export const installmentPlanSchema = z.object({
  description: z.string().min(1, "Descrição obrigatória"),
  type: z.enum(["INCOME", "EXPENSE"]).default("EXPENSE"),
  totalAmount: decimalString,
  currency: z.string().min(2).default("BRL"),
  installmentsCount: z.coerce.number().int().min(1, "Mínimo 1 parcela"),
  firstDueDate: dateString,
  frequency: z
    .enum(["WEEKLY", "BIWEEKLY", "MONTHLY", "BIMONTHLY", "QUARTERLY", "SEMIANNUAL", "ANNUAL"])
    .default("MONTHLY"),
  interval: z.coerce.number().int().min(1).default(1),
  accountId: optionalId,
  categoryId: optionalId,
  contactId: optionalId,
  notes: z.string().optional().nullable(),
});

// --- Classificação ---
export const categorySchema = z.object({
  name: z.string().min(1),
  kind: z.enum(["INCOME", "EXPENSE", "TRANSFER", "BOTH"]).default("BOTH"),
  parentId: optionalId,
  color: z.string().default("#64748b"),
  icon: z.string().optional().nullable(),
});

export const tagSchema = z.object({
  name: z.string().min(1),
  color: z.string().default("#64748b"),
});

export const contactSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["CUSTOMER", "SUPPLIER", "BOTH"]).default("BOTH"),
  taxId: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  phone: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const costCenterSchema = z.object({
  name: z.string().min(1),
  code: z.string().optional().nullable(),
});

export const projectSchema = z.object({
  name: z.string().min(1),
  code: z.string().optional().nullable(),
  status: z.enum(["ACTIVE", "DONE", "ARCHIVED"]).default("ACTIVE"),
});

export const budgetSchema = z.object({
  categoryId: optionalId,
  month: z.string().regex(/^\d{4}-\d{2}$/, "Formato YYYY-MM"),
  amount: decimalString,
  currency: z.string().min(2).default("BRL"),
  notes: z.string().optional().nullable(),
});

// --- Câmbio ---
export const exchangeRateSchema = z.object({
  baseCurrency: z.string().min(2),
  quoteCurrency: z.string().min(2),
  rate: decimalString,
  date: dateString,
  source: z.enum(["MANUAL", "AUTO", "HISTORICAL"]).default("MANUAL"),
});

// --- Regra de categorização ---
export const categorizationRuleSchema = z.object({
  name: z.string().min(1),
  matchField: z.enum(["DESCRIPTION", "CONTACT", "ACCOUNT", "AMOUNT", "CURRENCY", "KEYWORD"]),
  operator: z.enum(["CONTAINS", "EQUALS", "STARTS_WITH", "GT", "LT", "REGEX"]),
  value: z.string().min(1),
  setCategoryId: optionalId,
  setCostCenterId: optionalId,
  setProjectId: optionalId,
  setTags: z.string().optional().nullable(),
  priority: z.coerce.number().int().default(100),
  active: z.boolean().default(true),
});

// --- Confirmação de pagamento (do calendário / lista) ---
export const confirmPaymentSchema = z.object({
  paymentDate: dateString,
  actualAmount: optionalDecimal,
  accountId: optionalId,
});

export type EntityInput = z.infer<typeof entitySchema>;
export type AccountInput = z.infer<typeof accountSchema>;
export type TransactionInput = z.infer<typeof transactionSchema>;
export type RecurringRuleInput = z.infer<typeof recurringRuleSchema>;
export type InstallmentPlanInput = z.infer<typeof installmentPlanSchema>;
export { cuid, decimalString, dateString };
