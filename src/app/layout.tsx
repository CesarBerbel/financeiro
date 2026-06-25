import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Finanças — ERP Financeiro PF & PJ",
  description:
    "Controle de finanças pessoais e empresariais, multi-entidade e multi-moeda, com recorrências e projeção de saldo.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
