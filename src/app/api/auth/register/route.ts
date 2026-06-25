import { handler, created, parseBody, ApiError } from "@/lib/api";
import { registerSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { hashPassword, createSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export const POST = handler(async (req) => {
  const data = await parseBody(req, registerSchema);
  const email = data.email.toLowerCase();

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) throw new ApiError("E-mail já cadastrado", 409);

  const passwordHash = await hashPassword(data.password);
  const user = await prisma.user.create({
    data: { name: data.name, email, passwordHash },
  });

  await createSession(user.id);
  await writeAudit({ userId: user.id, action: "CREATE", targetType: "User", targetId: user.id, summary: "Cadastro de usuário" });

  return created({ id: user.id, name: user.name, email: user.email });
});
