import { handler, ok } from "@/lib/api";
import { destroySession, getCurrentUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export const POST = handler(async () => {
  const user = await getCurrentUser();
  if (user) {
    await writeAudit({ userId: user.id, action: "LOGOUT", targetType: "User", targetId: user.id });
  }
  await destroySession();
  return ok({ ok: true });
});
