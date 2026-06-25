"use client";

// Helpers de fetch para componentes cliente. Lançam Error com a mensagem do
// servidor quando a resposta não é ok; retornam o campo `data` do envelope.

async function request<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* sem corpo */
  }
  if (!res.ok) {
    const msg = json?.error ?? `Erro ${res.status}`;
    const err = new Error(msg) as Error & { details?: unknown; status?: number };
    err.details = json?.details;
    err.status = res.status;
    throw err;
  }
  return json?.data as T;
}

export const apiGet = <T>(url: string) => request<T>(url, "GET");
export const apiPost = <T>(url: string, body?: unknown) => request<T>(url, "POST", body ?? {});
export const apiPatch = <T>(url: string, body?: unknown) => request<T>(url, "PATCH", body ?? {});
export const apiPut = <T>(url: string, body?: unknown) => request<T>(url, "PUT", body ?? {});
export const apiDelete = <T>(url: string) => request<T>(url, "DELETE");
