# Finanças — ERP Financeiro PF & PJ

Sistema web de **controle de finanças pessoais e empresariais**, multiusuário, multi-moeda, com contas físicas e jurídicas, recorrências, parcelamentos, conversões cambiais e **projeção de saldo futuro**. Funciona como um ERP financeiro leve para pessoas físicas, autônomos e pequenas empresas.

> Stack: **Next.js 14 (App Router) · TypeScript · Prisma · SQLite · Tailwind CSS · Recharts**

---

## ✨ Principais recursos (MVP)

- **Multi-entidade**: uma conta de usuário gerencia várias entidades **PF** e **PJ**, com dados, contas, saldos e relatórios totalmente separados por entidade. Suporte a CPF/CNPJ/NIF/EIN/VAT.
- **Multi-moeda**: cada conta opera em sua própria moeda. Toda transação preserva **valor e moeda originais, taxa de câmbio e valor convertido** na moeda base. Taxas históricas nunca são sobrescritas.
- **Contas**: corrente, poupança, dinheiro, cartão de crédito, pré-pago, digital, internacional, investimento e **cripto**. Saldo por conta e **consolidado**.
- **Lançamentos**: receita, despesa, transferência, conversão cambial, pagamento de fatura, estorno, reembolso, ajuste de saldo, aporte, retirada de sócio, distribuição de lucro, pró-labore e empréstimo PF↔PJ.
- **Transferências classificadas** PF↔PJ (aporte, empréstimo, retirada, pró-labore, reembolso, distribuição) — **não contam como receita/despesa** nos relatórios.
- **Recorrências / contas fixas** em todas as frequências (diária → anual + personalizada), com regra de fim de semana, parcelas finitas e lembretes.
- **Parcelamentos** com geração de parcelas futuras e controle de status.
- **Lançamentos previstos** (materializados a partir de recorrências/parcelas) → base para calendário, projeção e previsto×realizado.
- **Projeção de saldo** (diária/semanal/mensal, por conta ou consolidada) com separação confirmado/previsto/atrasado e **simulação de cenários**.
- **Calendário financeiro** com contas a pagar/receber, atrasos, confirmação e reagendamento.
- **Relatórios**: fluxo de caixa, previsto×realizado, gastos por categoria, receitas por fonte, DRE simplificada e relatórios multi-moeda (saldo por moeda, exposição cambial).
- **Importação CSV** com conciliação e detecção de duplicidades.
- **Anexos** (comprovantes/notas) por lançamento.
- **Auditoria**: log de criação/alteração/exclusão com usuário, data, valor anterior e novo.
- **Permissões por entidade** (proprietário/admin/editor/leitor).

---

## 🚀 Como rodar (Windows / PowerShell)

Pré-requisitos: **Node.js 18+** (testado em Node 24) e npm.

```powershell
# 1. Instalar dependências
npm install

# 2. Gerar o cliente Prisma, criar o banco SQLite e popular com dados de demonstração
npm run setup        # = prisma generate + prisma db push + seed

# 3. Iniciar em modo desenvolvimento
npm run dev
```

Acesse **http://localhost:3000**.

### Credenciais de demonstração

| E-mail | Senha |
| --- | --- |
| `demo@financas.app` | `demo123` |

O seed cria duas entidades (**Pessoa Física** e **Minha Empresa LTDA**), contas em BRL/USD/BTC, categorias, contatos, lançamentos confirmados e previstos, uma recorrência de aluguel, um imposto recorrente e um parcelamento de 10×. Você também pode criar uma conta nova em **/register**.

### Scripts úteis

| Script | Descrição |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção (`prisma generate` + `next build`) |
| `npm start` | Servidor de produção |
| `npm run db:seed` | Repopular dados de demonstração |
| `npm run db:reset` | Resetar o banco e re-seedar |
| `npx prisma studio` | Inspecionar o banco visualmente |
| `npm run typecheck` | Checagem de tipos |

---

## 🏗️ Arquitetura

```
src/
  app/
    (auth)/            Login e cadastro
    (app)/             Área autenticada (sidebar + topbar)
      dashboard/  accounts/  transactions/  recurrences/  installments/
      calendar/  projection/  reports/  import/  contacts/  categories/
      audit/  settings/
    api/               Route Handlers (REST) por recurso
    onboarding/        Criação da primeira entidade
  components/
    ui/                Primitivos de UI (Button, Card, Input, Modal, Table, ...)
    layout/            Sidebar, Topbar, AppShell (seletor de entidade)
    <feature>/         Componentes client de cada módulo
  lib/                 Núcleo de domínio (contrato compartilhado)
prisma/
  schema.prisma        Modelo de dados completo
  seed.ts              Dados de demonstração
```

### Núcleo de domínio (`src/lib`)

| Arquivo | Responsabilidade |
| --- | --- |
| `constants.ts` | Tipos-união e rótulos PT-BR (SQLite não tem `enum`) + catálogo de moedas |
| `money.ts` | Matemática monetária exata com `Decimal` (decimal.js) |
| `fx.ts` | Resolução de taxas de câmbio e conversão para a moeda base |
| `balance.ts` | Saldo por conta e consolidado (modelo origem = saída / destino = entrada) |
| `recurrence.ts` | Geração de datas de ocorrência e materialização de lançamentos previstos |
| `projection.ts` | Motor de projeção de saldo futuro com cenários |
| `transactions.ts` | Normalização de lançamentos (valor convertido, regras de categorização) |
| `validation.ts` | Schemas zod compartilhados entre API e formulários |
| `auth.ts` / `access.ts` | Sessões (bcrypt + cookie) e controle de acesso por entidade |
| `audit.ts` | Registro de auditoria |
| `api.ts` / `client.ts` | Helpers de Route Handlers e de fetch no cliente |

### Decisões de modelagem

- **SQLite + Prisma**: campos "enum" são `String` (SQLite não suporta `enum`); valores documentados e tipados em `constants.ts`. Campos `Json` evitados (auditoria guarda JSON como texto). Valores monetários e taxas usam `Decimal`.
- **Lançamentos previstos** são `Transaction` com `status = PLANNED` (geradas por recorrências/parcelas), unificando calendário, projeção e previsto×realizado. Ao confirmar, o `plannedAmount` preserva o previsto quando o realizado difere.
- **Saldo** é sempre **recalculável a partir dos lançamentos**: conta como origem subtrai, como destino soma. Cartões de crédito ficam naturalmente negativos (dívida).
- **Transferências** (e tipos PF↔PJ) usam origem **e** destino e são excluídas de receita/despesa nos relatórios.
- **Janela de geração** de previstos configurável (`PROJECTION_HORIZON_MONTHS`, padrão 12 meses) — recorrências não geram lançamentos infinitos.

### Multiusuário e segurança

- Autenticação por e-mail/senha (hash **bcrypt**), sessões em banco + cookie `httpOnly`.
- Cada **entidade** pertence a um usuário (proprietário) e pode ter **membros** com papéis (`OWNER`/`ADMIN`/`EDITOR`/`VIEWER`). Todo acesso a dados é validado por `requireEntityAccess`.
- Histórico financeiro crítico não é apagado: contas/lançamentos confirmados são **arquivados/cancelados**, não removidos.

---

## 🗺️ Mapeamento com a especificação

Implementado o **MVP obrigatório** (seção 16) sobre um **modelo de dados completo** (seção 15: User, Entity, Account, Currency, ExchangeRate, Transaction, Category, Tag, Contact, Attachment, RecurringRule, InstallmentPlan, Budget, Invoice, Reminder, AuditLog, além de CostCenter, Project, EntityMembership, ImportBatch, BalanceSnapshot, CategorizationRule, ProjectionScenario).

A arquitetura foi pensada para evoluir (seção 18) com integração bancária, OCR, IA de categorização, alertas inteligentes, exportação contábil e API pública.

---

## 🔌 Variáveis de ambiente (`.env`)

```env
DATABASE_URL="file:./dev.db"
APP_SECRET="troque-em-producao"
PROJECTION_HORIZON_MONTHS="12"
```

---

## 📦 Migrar para PostgreSQL (futuro)

O schema é portável: troque o `datasource db` para `provider = "postgresql"`, ajuste `DATABASE_URL`, converta os campos "enum" para `enum` nativo (opcional) e rode `prisma migrate`.
