// ============================================================================
//  Constantes e tipos-união do domínio.
//  Como o SQLite (via Prisma) não suporta `enum`, todos os campos "enum" são
//  String no banco e tipados aqui. Cada conjunto vem com rótulos em PT-BR.
// ============================================================================

export type EntityType = "PF" | "PJ";
export const ENTITY_TYPES: Record<EntityType, string> = {
  PF: "Pessoa Física",
  PJ: "Pessoa Jurídica",
};

export type TaxIdType = "CPF" | "CNPJ" | "NIF" | "EIN" | "VAT" | "OTHER";
export const TAX_ID_TYPES: Record<TaxIdType, string> = {
  CPF: "CPF",
  CNPJ: "CNPJ",
  NIF: "NIF",
  EIN: "EIN",
  VAT: "VAT",
  OTHER: "Outro",
};

export type MembershipRole = "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";
export const MEMBERSHIP_ROLES: Record<MembershipRole, string> = {
  OWNER: "Proprietário",
  ADMIN: "Administrador",
  EDITOR: "Editor",
  VIEWER: "Leitor",
};
/** Papéis que podem criar/editar dados. */
export const WRITE_ROLES: MembershipRole[] = ["OWNER", "ADMIN", "EDITOR"];

export type AccountType =
  | "CHECKING"
  | "SAVINGS"
  | "CASH"
  | "CREDIT_CARD"
  | "PREPAID_CARD"
  | "DIGITAL"
  | "INTERNATIONAL"
  | "INVESTMENT"
  | "CRYPTO";
export const ACCOUNT_TYPES: Record<AccountType, string> = {
  CHECKING: "Conta corrente",
  SAVINGS: "Poupança",
  CASH: "Dinheiro / carteira",
  CREDIT_CARD: "Cartão de crédito",
  PREPAID_CARD: "Cartão pré-pago",
  DIGITAL: "Conta digital",
  INTERNATIONAL: "Conta internacional",
  INVESTMENT: "Investimento",
  CRYPTO: "Cripto",
};
/** Contas que representam dívida (saldo cresce com gastos). */
export const LIABILITY_ACCOUNT_TYPES: AccountType[] = ["CREDIT_CARD"];

export type AccountStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
export const ACCOUNT_STATUSES: Record<AccountStatus, string> = {
  ACTIVE: "Ativa",
  INACTIVE: "Inativa",
  ARCHIVED: "Arquivada",
};

export type Ownership = "PF" | "PJ";
export const OWNERSHIPS: Record<Ownership, string> = {
  PF: "Pessoa Física",
  PJ: "Pessoa Jurídica",
};

export type TransactionType =
  | "INCOME"
  | "EXPENSE"
  | "TRANSFER"
  | "FX_CONVERSION"
  | "INVOICE_PAYMENT"
  | "REVERSAL"
  | "REFUND"
  | "BALANCE_ADJUSTMENT"
  | "CAPITAL_CONTRIBUTION"
  | "PARTNER_WITHDRAWAL"
  | "PROFIT_DISTRIBUTION"
  | "PRO_LABORE"
  | "INTERCOMPANY_LOAN";
export const TRANSACTION_TYPES: Record<TransactionType, string> = {
  INCOME: "Receita",
  EXPENSE: "Despesa",
  TRANSFER: "Transferência",
  FX_CONVERSION: "Conversão cambial",
  INVOICE_PAYMENT: "Pagamento de fatura",
  REVERSAL: "Estorno",
  REFUND: "Reembolso",
  BALANCE_ADJUSTMENT: "Ajuste de saldo",
  CAPITAL_CONTRIBUTION: "Aporte de capital",
  PARTNER_WITHDRAWAL: "Retirada de sócio",
  PROFIT_DISTRIBUTION: "Distribuição de lucro",
  PRO_LABORE: "Pró-labore",
  INTERCOMPANY_LOAN: "Empréstimo PF↔PJ",
};

/** Tipos que movem dinheiro entre duas contas (não são receita/despesa). */
export const TRANSFER_LIKE_TYPES: TransactionType[] = [
  "TRANSFER",
  "FX_CONVERSION",
  "INVOICE_PAYMENT",
  "CAPITAL_CONTRIBUTION",
  "PARTNER_WITHDRAWAL",
  "PROFIT_DISTRIBUTION",
  "PRO_LABORE",
  "INTERCOMPANY_LOAN",
];
/** Tipos que entram como receita no fluxo de caixa. */
export const INFLOW_TYPES: TransactionType[] = ["INCOME", "REFUND"];
/** Tipos que saem como despesa no fluxo de caixa. */
export const OUTFLOW_TYPES: TransactionType[] = ["EXPENSE", "REVERSAL"];

export type TransferKind =
  | "CONTRIBUTION"
  | "LOAN"
  | "WITHDRAWAL"
  | "PRO_LABORE"
  | "REIMBURSEMENT"
  | "PROFIT_DISTRIBUTION";
export const TRANSFER_KINDS: Record<TransferKind, string> = {
  CONTRIBUTION: "Aporte",
  LOAN: "Empréstimo",
  WITHDRAWAL: "Retirada",
  PRO_LABORE: "Pró-labore",
  REIMBURSEMENT: "Reembolso",
  PROFIT_DISTRIBUTION: "Distribuição de lucro",
};

export type TransactionStatus =
  | "PLANNED"
  | "CONFIRMED"
  | "RECONCILED"
  | "CANCELED"
  | "OVERDUE";
export const TRANSACTION_STATUSES: Record<TransactionStatus, string> = {
  PLANNED: "Previsto",
  CONFIRMED: "Confirmado",
  RECONCILED: "Conciliado",
  CANCELED: "Cancelado",
  OVERDUE: "Atrasado",
};
/** Status que efetivamente impactam o saldo realizado da conta. */
export const REALIZED_STATUSES: TransactionStatus[] = ["CONFIRMED", "RECONCILED"];

export type CategoryKind = "INCOME" | "EXPENSE" | "TRANSFER" | "BOTH";
export const CATEGORY_KINDS: Record<CategoryKind, string> = {
  INCOME: "Receita",
  EXPENSE: "Despesa",
  TRANSFER: "Transferência",
  BOTH: "Ambos",
};

export type ContactType = "CUSTOMER" | "SUPPLIER" | "BOTH";
export const CONTACT_TYPES: Record<ContactType, string> = {
  CUSTOMER: "Cliente",
  SUPPLIER: "Fornecedor",
  BOTH: "Cliente/Fornecedor",
};

export type Frequency =
  | "DAILY"
  | "WEEKLY"
  | "BIWEEKLY"
  | "MONTHLY"
  | "BIMONTHLY"
  | "QUARTERLY"
  | "SEMIANNUAL"
  | "ANNUAL"
  | "CUSTOM";
export const FREQUENCIES: Record<Frequency, string> = {
  DAILY: "Diária",
  WEEKLY: "Semanal",
  BIWEEKLY: "Quinzenal",
  MONTHLY: "Mensal",
  BIMONTHLY: "Bimestral",
  QUARTERLY: "Trimestral",
  SEMIANNUAL: "Semestral",
  ANNUAL: "Anual",
  CUSTOM: "Personalizada",
};

export type AmountType = "FIXED" | "VARIABLE" | "ESTIMATED";
export const AMOUNT_TYPES: Record<AmountType, string> = {
  FIXED: "Fixo",
  VARIABLE: "Variável",
  ESTIMATED: "Estimado",
};

export type WeekendRule = "NONE" | "PREVIOUS_BUSINESS_DAY" | "NEXT_BUSINESS_DAY";
export const WEEKEND_RULES: Record<WeekendRule, string> = {
  NONE: "Manter no dia",
  PREVIOUS_BUSINESS_DAY: "Antecipar p/ dia útil",
  NEXT_BUSINESS_DAY: "Adiar p/ dia útil",
};

export type RecurringStatus = "ACTIVE" | "PAUSED" | "ENDED";
export const RECURRING_STATUSES: Record<RecurringStatus, string> = {
  ACTIVE: "Ativa",
  PAUSED: "Pausada",
  ENDED: "Encerrada",
};

export type InvoiceStatus = "OPEN" | "CLOSED" | "PAID";
export const INVOICE_STATUSES: Record<InvoiceStatus, string> = {
  OPEN: "Aberta",
  CLOSED: "Fechada",
  PAID: "Paga",
};

export type AuditAction =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "CONFIRM"
  | "CANCEL"
  | "RECONCILE"
  | "LOGIN"
  | "LOGOUT"
  | "IMPORT"
  | "GENERATE";
export const AUDIT_ACTIONS: Record<AuditAction, string> = {
  CREATE: "Criação",
  UPDATE: "Alteração",
  DELETE: "Exclusão",
  CONFIRM: "Confirmação",
  CANCEL: "Cancelamento",
  RECONCILE: "Conciliação",
  LOGIN: "Login",
  LOGOUT: "Logout",
  IMPORT: "Importação",
  GENERATE: "Geração automática",
};

export type RuleMatchField =
  | "DESCRIPTION"
  | "CONTACT"
  | "ACCOUNT"
  | "AMOUNT"
  | "CURRENCY"
  | "KEYWORD";
export const RULE_MATCH_FIELDS: Record<RuleMatchField, string> = {
  DESCRIPTION: "Descrição",
  CONTACT: "Contato",
  ACCOUNT: "Conta",
  AMOUNT: "Valor",
  CURRENCY: "Moeda",
  KEYWORD: "Palavra-chave",
};

export type RuleOperator =
  | "CONTAINS"
  | "EQUALS"
  | "STARTS_WITH"
  | "GT"
  | "LT"
  | "REGEX";
export const RULE_OPERATORS: Record<RuleOperator, string> = {
  CONTAINS: "Contém",
  EQUALS: "Igual a",
  STARTS_WITH: "Começa com",
  GT: "Maior que",
  LT: "Menor que",
  REGEX: "Regex",
};

// ---------------------------------------------------------------------------
//  Catálogo de moedas usado para formatação e seleção.
//  (A tabela Currency no banco é populada a partir desta lista no seed.)
// ---------------------------------------------------------------------------
export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  isCrypto?: boolean;
}

export const CURRENCY_CATALOG: CurrencyInfo[] = [
  { code: "BRL", name: "Real Brasileiro", symbol: "R$", decimals: 2 },
  { code: "USD", name: "Dólar Americano", symbol: "US$", decimals: 2 },
  { code: "EUR", name: "Euro", symbol: "€", decimals: 2 },
  { code: "GBP", name: "Libra Esterlina", symbol: "£", decimals: 2 },
  { code: "JPY", name: "Iene", symbol: "¥", decimals: 0 },
  { code: "CHF", name: "Franco Suíço", symbol: "CHF", decimals: 2 },
  { code: "ARS", name: "Peso Argentino", symbol: "$", decimals: 2 },
  { code: "CAD", name: "Dólar Canadense", symbol: "C$", decimals: 2 },
  { code: "AUD", name: "Dólar Australiano", symbol: "A$", decimals: 2 },
  { code: "CNY", name: "Yuan", symbol: "¥", decimals: 2 },
  { code: "BTC", name: "Bitcoin", symbol: "₿", decimals: 8, isCrypto: true },
  { code: "ETH", name: "Ethereum", symbol: "Ξ", decimals: 8, isCrypto: true },
  { code: "USDT", name: "Tether", symbol: "₮", decimals: 2, isCrypto: true },
];

export const CURRENCY_MAP: Record<string, CurrencyInfo> = Object.fromEntries(
  CURRENCY_CATALOG.map((c) => [c.code, c]),
);

export function currencyInfo(code: string): CurrencyInfo {
  return (
    CURRENCY_MAP[code] ?? { code, name: code, symbol: code, decimals: 2 }
  );
}

// Janela padrão de geração de lançamentos futuros (em meses).
export const PROJECTION_HORIZON_MONTHS = Number(
  process.env.PROJECTION_HORIZON_MONTHS ?? "12",
);

// Cookies
export const SESSION_COOKIE = "financas_session";
export const ENTITY_COOKIE = "financas_entity";

// Tabela genérica de labels (helper para componentes)
export function label<T extends string>(
  map: Record<string, string>,
  key: T | null | undefined,
): string {
  if (!key) return "—";
  return map[key] ?? key;
}
