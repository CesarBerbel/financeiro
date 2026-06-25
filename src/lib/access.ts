// Controle de acesso a entidades financeiras e seleção da entidade ativa.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { getCurrentUser } from "./auth";
import { ENTITY_COOKIE, WRITE_ROLES, type MembershipRole } from "./constants";
import type { Entity, User } from "@prisma/client";

export class AccessError extends Error {
  constructor(
    message: string,
    public status = 403,
  ) {
    super(message);
  }
}

/** Todas as entidades a que o usuário tem acesso (dono ou membro). */
export async function getAccessibleEntities(userId: string): Promise<Entity[]> {
  return prisma.entity.findMany({
    where: {
      OR: [{ ownerId: userId }, { memberships: { some: { userId } } }],
    },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
}

/** Papel do usuário em uma entidade ("OWNER" se for dono). */
export async function getRole(
  userId: string,
  entityId: string,
): Promise<MembershipRole | null> {
  const entity = await prisma.entity.findUnique({ where: { id: entityId } });
  if (!entity) return null;
  if (entity.ownerId === userId) return "OWNER";
  const membership = await prisma.entityMembership.findUnique({
    where: { userId_entityId: { userId, entityId } },
  });
  return (membership?.role as MembershipRole) ?? null;
}

export async function canAccess(userId: string, entityId: string): Promise<boolean> {
  return (await getRole(userId, entityId)) !== null;
}

export async function canWrite(userId: string, entityId: string): Promise<boolean> {
  const role = await getRole(userId, entityId);
  return role !== null && WRITE_ROLES.includes(role);
}

/** Garante usuário logado; redireciona para /login caso contrário. */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export interface ActiveContext {
  user: User;
  entity: Entity;
  entities: Entity[];
  role: MembershipRole;
}

/**
 * Resolve o contexto ativo (usuário + entidade selecionada via cookie).
 * Redireciona para /login se não autenticado e para /onboarding se não houver
 * entidades. A entidade ativa vem do cookie ENTITY_COOKIE ou da primeira acessível.
 */
export async function getActiveContext(): Promise<ActiveContext> {
  const user = await requireUser();
  const entities = await getAccessibleEntities(user.id);
  if (entities.length === 0) redirect("/onboarding");

  const cookieEntityId = cookies().get(ENTITY_COOKIE)?.value;
  const entity =
    entities.find((e) => e.id === cookieEntityId) ?? entities[0];

  const role =
    entity.ownerId === user.id
      ? "OWNER"
      : ((
          await prisma.entityMembership.findUnique({
            where: { userId_entityId: { userId: user.id, entityId: entity.id } },
          })
        )?.role as MembershipRole) ?? "VIEWER";

  return { user, entity, entities, role };
}

/** Versão para route handlers: lança AccessError em vez de redirecionar. */
export async function requireEntityAccess(
  entityId: string,
  opts: { write?: boolean } = {},
): Promise<{ user: User; role: MembershipRole }> {
  const user = await getCurrentUser();
  if (!user) throw new AccessError("Não autenticado", 401);
  const role = await getRole(user.id, entityId);
  if (!role) throw new AccessError("Sem acesso a esta entidade", 403);
  if (opts.write && !WRITE_ROLES.includes(role)) {
    throw new AccessError("Permissão insuficiente para escrita", 403);
  }
  return { user, role };
}
