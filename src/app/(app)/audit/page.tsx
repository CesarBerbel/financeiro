import { getActiveContext } from "@/lib/access";
import { prisma } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { PageHeader, EmptyState } from "@/components/ui";
import { ScrollText } from "lucide-react";
import { AuditLogView } from "@/components/audit/audit-log-view";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const { entity } = await getActiveContext();

  const logs = await prisma.auditLog.findMany({
    where: { entityId: entity.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  });

  const rows = serialize(logs);

  return (
    <>
      <PageHeader
        title="Auditoria"
        description="Histórico de alterações relevantes"
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="h-10 w-10" />}
          title="Nenhum registro de auditoria"
          description="As ações de criação, alteração e exclusão aparecerão aqui."
        />
      ) : (
        <AuditLogView logs={rows} />
      )}
    </>
  );
}
