// Seed de demonstração: usuário, entidades PF/PJ, contas multi-moeda,
// categorias, contatos, lançamentos, recorrência e parcelamento.
import { PrismaClient, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { CURRENCY_CATALOG } from "../src/lib/constants";
import { generateRuleOccurrences } from "../src/lib/recurrence";
import { splitInstallments } from "../src/lib/money";

const prisma = new PrismaClient();
const D = (v: number | string) => new Prisma.Decimal(v);

function utc(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d));
}
function addMonths(date: Date, months: number): Date {
  const r = new Date(date);
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

async function main() {
  console.log("🌱 Iniciando seed...");

  // Moedas
  for (const c of CURRENCY_CATALOG) {
    await prisma.currency.upsert({
      where: { code: c.code },
      update: { name: c.name, symbol: c.symbol, decimals: c.decimals, isCrypto: !!c.isCrypto },
      create: { code: c.code, name: c.name, symbol: c.symbol, decimals: c.decimals, isCrypto: !!c.isCrypto },
    });
  }

  // Taxas de câmbio (1 base = rate quote)
  const today = new Date();
  const rateDate = utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 1);
  const rates: [string, string, number][] = [
    ["USD", "BRL", 5.42],
    ["EUR", "BRL", 5.88],
    ["GBP", "BRL", 6.85],
    ["BTC", "BRL", 350000],
    ["USDT", "BRL", 5.4],
  ];
  for (const [b, q, r] of rates) {
    await prisma.exchangeRate.upsert({
      where: { baseCurrency_quoteCurrency_date_source: { baseCurrency: b, quoteCurrency: q, date: rateDate, source: "MANUAL" } },
      update: { rate: D(r) },
      create: { baseCurrency: b, quoteCurrency: q, rate: D(r), date: rateDate, source: "MANUAL" },
    });
  }

  // Usuário demo
  const passwordHash = await bcrypt.hash("demo123", 10);
  const user = await prisma.user.upsert({
    where: { email: "demo@financas.app" },
    update: {},
    create: { email: "demo@financas.app", name: "Usuário Demo", passwordHash },
  });
  console.log("👤 Usuário: demo@financas.app / senha: demo123");

  // Limpa dados anteriores deste usuário (reexecução idempotente)
  const oldEntities = await prisma.entity.findMany({ where: { ownerId: user.id }, select: { id: true } });
  if (oldEntities.length > 0) {
    await prisma.entity.deleteMany({ where: { ownerId: user.id } });
  }

  // ---------------- Entidade PF ----------------
  const pf = await prisma.entity.create({
    data: {
      ownerId: user.id, name: "Pessoa Física", type: "PF",
      taxIdType: "CPF", taxId: "123.456.789-00", baseCurrency: "BRL", country: "BR", color: "#2563eb",
    },
  });

  const pfChecking = await prisma.account.create({
    data: { entityId: pf.id, name: "Nubank", type: "CHECKING", institution: "Nubank", currency: "BRL", initialBalance: D(8500), ownership: "PF" },
  });
  const pfCash = await prisma.account.create({
    data: { entityId: pf.id, name: "Carteira", type: "CASH", currency: "BRL", initialBalance: D(350), ownership: "PF" },
  });
  const pfUsd = await prisma.account.create({
    data: { entityId: pf.id, name: "Wise USD", type: "INTERNATIONAL", institution: "Wise", currency: "USD", initialBalance: D(1200), ownership: "PF", country: "US" },
  });
  const pfCrypto = await prisma.account.create({
    data: { entityId: pf.id, name: "Binance BTC", type: "CRYPTO", institution: "Binance", currency: "BTC", initialBalance: D("0.05"), ownership: "PF" },
  });
  const pfCard = await prisma.account.create({
    data: { entityId: pf.id, name: "Cartão Itaú", type: "CREDIT_CARD", institution: "Itaú", currency: "BRL", initialBalance: D(0), ownership: "PF", creditLimit: D(12000), closingDay: 28, dueDay: 8 },
  });

  // Categorias PF
  const catSalary = await prisma.category.create({ data: { entityId: pf.id, name: "Salário", kind: "INCOME", color: "#16a34a" } });
  const catHousing = await prisma.category.create({ data: { entityId: pf.id, name: "Moradia", kind: "EXPENSE", color: "#dc2626" } });
  const catFood = await prisma.category.create({ data: { entityId: pf.id, name: "Alimentação", kind: "EXPENSE", color: "#ea580c" } });
  const catSubs = await prisma.category.create({ data: { entityId: pf.id, name: "Assinaturas", kind: "EXPENSE", color: "#7c3aed" } });
  await prisma.category.create({ data: { entityId: pf.id, name: "Streaming", kind: "EXPENSE", parentId: catSubs.id, color: "#7c3aed" } });

  // Tags PF
  const tagEssential = await prisma.tag.create({ data: { entityId: pf.id, name: "essencial", color: "#0ea5e9" } });
  await prisma.tag.create({ data: { entityId: pf.id, name: "lazer", color: "#f59e0b" } });

  // Contatos PF
  const landlord = await prisma.contact.create({ data: { entityId: pf.id, name: "Imobiliária Lar", type: "SUPPLIER" } });

  // Lançamentos PF
  await prisma.transaction.create({
    data: {
      entityId: pf.id, type: "INCOME", description: "Salário", status: "CONFIRMED",
      destAccountId: pfChecking.id, categoryId: catSalary.id,
      competenceDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 5),
      paymentDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 5),
      originalAmount: D(7800), originalCurrency: "BRL", convertedAmount: D(7800), convertedCurrency: "BRL",
      createdById: user.id,
    },
  });
  await prisma.transaction.create({
    data: {
      entityId: pf.id, type: "EXPENSE", description: "Supermercado", status: "CONFIRMED",
      sourceAccountId: pfCard.id, categoryId: catFood.id,
      competenceDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 8),
      originalAmount: D(642.9), originalCurrency: "BRL", convertedAmount: D(642.9), convertedCurrency: "BRL",
      tags: { connect: [{ id: tagEssential.id }] }, createdById: user.id,
    },
  });
  // Conversão cambial: compra de USD com BRL
  await prisma.transaction.create({
    data: {
      entityId: pf.id, type: "FX_CONVERSION", description: "Compra de USD", status: "CONFIRMED",
      sourceAccountId: pfChecking.id, destAccountId: pfUsd.id,
      competenceDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 10),
      paymentDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 10),
      originalAmount: D(2710), originalCurrency: "BRL",
      destAmount: D(500), destCurrency: "USD", exchangeRate: D("0.1845"),
      spread: D(15), taxes: D(30.2),
      convertedAmount: D(2710), convertedCurrency: "BRL", createdById: user.id,
    },
  });

  // Recorrência PF: aluguel mensal
  const aluguel = await prisma.recurringRule.create({
    data: {
      entityId: pf.id, description: "Aluguel", type: "EXPENSE", amountType: "FIXED",
      amount: D(2300), currency: "BRL", sourceAccountId: pfChecking.id, categoryId: catHousing.id, contactId: landlord.id,
      frequency: "MONTHLY", startDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 1), dueDay: 10,
      weekendRule: "NEXT_BUSINESS_DAY", reminderDaysBefore: 3, status: "ACTIVE",
    },
  });
  // Recorrência PF: assinatura mensal
  await prisma.recurringRule.create({
    data: {
      entityId: pf.id, description: "Spotify", type: "EXPENSE", amountType: "FIXED",
      amount: D(34.9), currency: "BRL", sourceAccountId: pfCard.id, categoryId: catSubs.id,
      frequency: "MONTHLY", startDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 15), dueDay: 15, status: "ACTIVE",
    },
  });

  // Gera lançamentos previstos das recorrências (12 meses)
  const horizon = addMonths(today, 12);
  for (const rule of await prisma.recurringRule.findMany({ where: { entityId: pf.id } })) {
    await generateRuleOccurrences(rule, horizon, "BRL");
  }

  // Parcelamento PF: notebook em 10x
  const plan = await prisma.installmentPlan.create({
    data: {
      entityId: pf.id, description: "Notebook Dell", type: "EXPENSE", totalAmount: D(6000), currency: "BRL",
      installmentsCount: 10, firstDueDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 20),
      frequency: "MONTHLY", accountId: pfCard.id, status: "ACTIVE",
    },
  });
  const parts = splitInstallments(6000, 10, "BRL");
  for (let i = 0; i < parts.length; i++) {
    const due = addMonths(plan.firstDueDate, i);
    await prisma.transaction.create({
      data: {
        entityId: pf.id, type: "EXPENSE", description: `Notebook Dell (${i + 1}/10)`, status: "PLANNED",
        sourceAccountId: pfCard.id, installmentPlanId: plan.id, installmentNumber: i + 1,
        competenceDate: due, dueDate: due,
        originalAmount: parts[i], originalCurrency: "BRL", convertedAmount: parts[i], convertedCurrency: "BRL", plannedAmount: parts[i],
      },
    });
  }

  // Orçamento PF
  const mk = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, "0")}`;
  await prisma.budget.create({ data: { entityId: pf.id, categoryId: catFood.id, month: mk, amount: D(1200), currency: "BRL" } });

  // ---------------- Entidade PJ ----------------
  const pj = await prisma.entity.create({
    data: {
      ownerId: user.id, name: "Minha Empresa LTDA", type: "PJ",
      taxIdType: "CNPJ", taxId: "12.345.678/0001-99", baseCurrency: "BRL", country: "BR", color: "#0891b2",
    },
  });
  const pjChecking = await prisma.account.create({
    data: { entityId: pj.id, name: "Conta PJ Inter", type: "CHECKING", institution: "Inter", currency: "BRL", initialBalance: D(45000), ownership: "PJ" },
  });
  await prisma.account.create({
    data: { entityId: pj.id, name: "Cartão Corporativo", type: "CREDIT_CARD", institution: "Inter", currency: "BRL", initialBalance: D(0), ownership: "PJ", creditLimit: D(30000), closingDay: 25, dueDay: 5 },
  });
  const pjUsd = await prisma.account.create({
    data: { entityId: pj.id, name: "Payoneer USD", type: "INTERNATIONAL", institution: "Payoneer", currency: "USD", initialBalance: D(5200), ownership: "PJ", country: "US" },
  });

  const catRevenue = await prisma.category.create({ data: { entityId: pj.id, name: "Receita de Serviços", kind: "INCOME", color: "#16a34a" } });
  const catProlabore = await prisma.category.create({ data: { entityId: pj.id, name: "Pró-labore", kind: "EXPENSE", color: "#d97706" } });
  const catTax = await prisma.category.create({ data: { entityId: pj.id, name: "Impostos", kind: "EXPENSE", color: "#b91c1c" } });
  const ccOps = await prisma.costCenter.create({ data: { entityId: pj.id, name: "Operações", code: "OPS" } });
  const projAlpha = await prisma.project.create({ data: { entityId: pj.id, name: "Projeto Alpha", code: "ALPHA", status: "ACTIVE" } });
  const client1 = await prisma.contact.create({ data: { entityId: pj.id, name: "Cliente ACME Corp", type: "CUSTOMER", taxId: "98.765.432/0001-10" } });

  await prisma.transaction.create({
    data: {
      entityId: pj.id, type: "INCOME", description: "NF 1042 - Consultoria", status: "CONFIRMED",
      destAccountId: pjChecking.id, categoryId: catRevenue.id, costCenterId: ccOps.id, projectId: projAlpha.id, contactId: client1.id,
      competenceDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 3),
      paymentDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 3),
      originalAmount: D(18000), originalCurrency: "BRL", convertedAmount: D(18000), convertedCurrency: "BRL", createdById: user.id,
    },
  });
  // Receita em USD (exportação de serviço)
  await prisma.transaction.create({
    data: {
      entityId: pj.id, type: "INCOME", description: "Invoice #88 - Cliente US", status: "CONFIRMED",
      destAccountId: pjUsd.id, categoryId: catRevenue.id, contactId: client1.id,
      competenceDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 6),
      paymentDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 6),
      originalAmount: D(3000), originalCurrency: "USD", convertedAmount: D(16260), convertedCurrency: "BRL", exchangeRate: D("5.42"), createdById: user.id,
    },
  });
  // Pró-labore: PJ -> PF (transferência classificada)
  await prisma.transaction.create({
    data: {
      entityId: pj.id, type: "PRO_LABORE", description: "Pró-labore mensal", status: "CONFIRMED", transferKind: "PRO_LABORE",
      sourceAccountId: pjChecking.id, destAccountId: pfChecking.id, categoryId: catProlabore.id,
      competenceDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 5),
      paymentDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 5),
      originalAmount: D(5000), originalCurrency: "BRL", destAmount: D(5000), destCurrency: "BRL",
      convertedAmount: D(5000), convertedCurrency: "BRL", createdById: user.id,
    },
  });

  // Imposto recorrente (DAS) PJ
  const das = await prisma.recurringRule.create({
    data: {
      entityId: pj.id, description: "DAS Simples Nacional", type: "EXPENSE", amountType: "ESTIMATED",
      amount: D(1450), currency: "BRL", sourceAccountId: pjChecking.id, categoryId: catTax.id,
      frequency: "MONTHLY", startDate: utc(today.getUTCFullYear(), today.getUTCMonth() + 1, 1), dueDay: 20, status: "ACTIVE",
    },
  });
  await generateRuleOccurrences(das, horizon, "BRL");

  // Permissão: o próprio dono já tem acesso; cria membership explícita de exemplo? (não necessário)

  console.log("✅ Seed concluído.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
