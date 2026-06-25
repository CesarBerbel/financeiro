"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Menu, Sun, Moon, ChevronDown, LogOut, Building2, User as UserIcon } from "lucide-react";
import { apiPost } from "@/lib/client";
import { cn } from "@/lib/utils";
import { ENTITY_TYPES, type EntityType } from "@/lib/constants";

interface EntityLite {
  id: string;
  name: string;
  type: string;
  baseCurrency: string;
  color: string;
}

interface TopbarProps {
  user: { name: string; email: string };
  entities: EntityLite[];
  activeEntityId: string;
  onMenuClick: () => void;
}

export function Topbar({ user, entities, activeEntityId, onMenuClick }: TopbarProps) {
  const router = useRouter();
  const [switching, setSwitching] = React.useState(false);

  async function switchEntity(id: string) {
    if (id === activeEntityId) return;
    setSwitching(true);
    try {
      await apiPost("/api/context/entity", { entityId: id });
      router.refresh();
    } finally {
      setSwitching(false);
    }
  }

  function toggleTheme() {
    const root = document.documentElement;
    const dark = root.classList.toggle("dark");
    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {}
  }

  const active = entities.find((e) => e.id === activeEntityId);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-card/80 px-4 backdrop-blur">
      <button
        onClick={onMenuClick}
        className="rounded-md p-2 hover:bg-accent lg:hidden"
        aria-label="Abrir menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Seletor de entidade */}
      <div className="flex items-center gap-2">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-lg text-white"
          style={{ backgroundColor: active?.color ?? "#2563eb" }}
        >
          {active?.type === "PJ" ? <Building2 className="h-4 w-4" /> : <UserIcon className="h-4 w-4" />}
        </span>
        <div className="relative">
          <select
            value={activeEntityId}
            disabled={switching}
            onChange={(e) => switchEntity(e.target.value)}
            className="h-9 cursor-pointer appearance-none rounded-md border border-input bg-card pl-3 pr-8 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {entities.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {ENTITY_TYPES[e.type as EntityType] ?? e.type}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        </div>
        {active && (
          <span className="hidden text-xs text-muted-foreground sm:inline">
            Moeda base: <strong>{active.baseCurrency}</strong>
          </span>
        )}
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <button onClick={toggleTheme} className="rounded-md p-2 hover:bg-accent" aria-label="Alternar tema">
          <Sun className="h-5 w-5 dark:hidden" />
          <Moon className="hidden h-5 w-5 dark:block" />
        </button>
        <UserMenu user={user} />
      </div>
    </header>
  );
}

function UserMenu({ user }: { user: { name: string; email: string } }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function logout() {
    await apiPost("/api/auth/logout");
    router.push("/login");
    router.refresh();
  }

  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-md p-1.5 hover:bg-accent"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
          {initials}
        </span>
        <ChevronDown className="h-4 w-4 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 rounded-lg border bg-popover p-1 shadow-lg">
          <div className="border-b px-3 py-2">
            <p className="text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
          <button
            onClick={logout}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-destructive hover:bg-accent",
            )}
          >
            <LogOut className="h-4 w-4" /> Sair
          </button>
        </div>
      )}
    </div>
  );
}
