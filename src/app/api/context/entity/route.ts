import { cookies } from "next/headers";
import { handler, ok, parseBody, ApiError } from "@/lib/api";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { canAccess } from "@/lib/access";
import { ENTITY_COOKIE } from "@/lib/constants";

const schema = z.object({ entityId: z.string().min(1) });

export const POST = handler(async (req) => {
  const user = await getCurrentUser();
  if (!user) throw new ApiError("Não autenticado", 401);

  const { entityId } = await parseBody(req, schema);
  if (!(await canAccess(user.id, entityId))) {
    throw new ApiError("Sem acesso a esta entidade", 403);
  }

  cookies().set(ENTITY_COOKIE, entityId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return ok({ entityId });
});
