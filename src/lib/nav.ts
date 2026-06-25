import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  Repeat,
  CreditCard,
  CalendarDays,
  TrendingUp,
  BarChart3,
  Upload,
  Users,
  Tags,
  ScrollText,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

// Contrato de rotas da aplicação (cada item corresponde a uma página em (app)/).
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Geral",
    items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    title: "Movimentações",
    items: [
      { href: "/accounts", label: "Contas", icon: Wallet },
      { href: "/transactions", label: "Lançamentos", icon: ArrowLeftRight },
      { href: "/recurrences", label: "Recorrências", icon: Repeat },
      { href: "/installments", label: "Parcelamentos", icon: CreditCard },
      { href: "/calendar", label: "Calendário", icon: CalendarDays },
    ],
  },
  {
    title: "Análise",
    items: [
      { href: "/projection", label: "Projeção de saldo", icon: TrendingUp },
      { href: "/reports", label: "Relatórios", icon: BarChart3 },
    ],
  },
  {
    title: "Dados & Configuração",
    items: [
      { href: "/import", label: "Importar (CSV)", icon: Upload },
      { href: "/contacts", label: "Contatos", icon: Users },
      { href: "/categories", label: "Categorias & Tags", icon: Tags },
      { href: "/audit", label: "Auditoria", icon: ScrollText },
      { href: "/settings", label: "Configurações", icon: Settings },
    ],
  },
];
