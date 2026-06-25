import { handler, ok, parseBody, ApiError } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { verifyPassword, createSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export const POST = handler(async (req) => {
  const { email, password } = await parseBody(req, loginSchema);
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new ApiError("E-mail ou senha inválidos", 401);
  }
  await createSession(user.id);
  await writeAudit({ userId: user.id, action: "LOGIN", targetType: "User", targetId: user.id });
  return ok({ id: user.id, name: user.name, email: user.email });
});
