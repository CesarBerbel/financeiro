"use client";

import * as React from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { cn } from "@/lib/utils";

interface EntityLite {
  id: string;
  name: string;
  type: string;
  baseCurrency: string;
  color: string;
}

interface AppShellProps {
  user: { name: string; email: string };
  entities: EntityLite[];
  activeEntityId: string;
  children: React.ReactNode;
}

export function AppShell({ user, entities, activeEntityId, children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  // Aplica o tema salvo no carregamento.
  React.useEffect(() => {
    try {
      const t = localStorage.getItem("theme");
      if (t === "dark") document.documentElement.classList.add("dark");
    } catch {}
  }, []);

  return (
    <div className="flex min-h-screen">
      {/* Sidebar desktop */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="fixed inset-y-0 w-64">
          <Sidebar />
        </div>
      </aside>

      {/* Sidebar mobile (drawer) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          user={user}
          entities={entities}
          activeEntityId={activeEntityId}
          onMenuClick={() => setMobileOpen(true)}
        />
        <main className={cn("flex-1 p-4 sm:p-6 lg:p-8")}>
          <div className="mx-auto w-full max-w-7xl space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
