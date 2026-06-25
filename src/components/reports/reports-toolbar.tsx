"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Filter } from "lucide-react";
import { Button, Input, Field } from "@/components/ui";
import { cn } from "@/lib/utils";
import { REPORT_TABS, type ReportTab } from "@/app/(app)/reports/_data";

export function ReportsToolbar({
  activeTab,
  from,
  to,
}: {
  activeTab: ReportTab;
  from: string;
  to: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function hrefForTab(tab: ReportTab): string {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    return `${pathname}?${params.toString()}`;
  }

  function applyPeriod(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", activeTab);
    params.set("from", String(form.get("from") ?? from));
    params.set("to", String(form.get("to") ?? to));
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={applyPeriod}
        className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4"
      >
        <Field label="De">
          <Input type="date" name="from" defaultValue={from} />
        </Field>
        <Field label="Até">
          <Input type="date" name="to" defaultValue={to} />
        </Field>
        <Button type="submit">
          <Filter className="h-4 w-4" /> Aplicar período
        </Button>
        <p className="ml-auto self-center text-xs text-muted-foreground">
          O período filtra por data de competência.
        </p>
      </form>

      <nav className="flex flex-wrap gap-1 border-b">
        {REPORT_TABS.map((tab) => {
          const active = tab.key === activeTab;
          return (
            <Link
              key={tab.key}
              href={hrefForTab(tab.key)}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
