import { getActiveContext } from "@/lib/access";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, entity, entities } = await getActiveContext();

  return (
    <AppShell
      user={{ name: user.name, email: user.email }}
      activeEntityId={entity.id}
      entities={entities.map((e) => ({
        id: e.id,
        name: e.name,
        type: e.type,
        baseCurrency: e.baseCurrency,
        color: e.color,
      }))}
    >
      {children}
    </AppShell>
  );
}
