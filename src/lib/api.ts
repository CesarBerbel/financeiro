// Helpers para route handlers: parsing, respostas JSON e tratamento de erro.
import { NextResponse } from "next/server";
import { ZodError, type ZodSchema } from "zod";
import { AccessError } from "./access";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status });
}

export function created<T>(data: T) {
  return NextResponse.json({ data }, { status: 201 });
}

export function fail(message: string, status = 400, extra?: unknown) {
  return NextResponse.json({ error: message, details: extra }, { status });
}

/** Faz parse + validação do corpo JSON com um schema zod. */
export async function parseBody<T>(req: Request, schema: ZodSchema<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiError("Corpo JSON inválido", 400);
  }
  return schema.parse(json);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/**
 * Envolve um route handler tratando erros comuns (zod, acesso, ApiError).
 * Uso: export const POST = handler(async (req, ctx) => { ... return ok(x) })
 */
export function handler(
  fn: (req: Request, ctx: { params: Record<string, string> }) => Promise<Response>,
) {
  return async (req: Request, ctx: { params: Record<string, string> }) => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof ZodError) {
        return fail("Dados inválidos", 422, err.flatten());
      }
      if (err instanceof AccessError) {
        return fail(err.message, err.status);
      }
      if (err instanceof ApiError) {
        return fail(err.message, err.status);
      }
      console.error("[api] erro não tratado:", err);
      return fail("Erro interno do servidor", 500);
    }
  };
}

/** Lê query params como objeto simples. */
export function searchParams(req: Request): URLSearchParams {
  return new URL(req.url).searchParams;
}
