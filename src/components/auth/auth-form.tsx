"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, Button, Input, Field, Spinner } from "@/components/ui";
import { apiPost } from "@/lib/client";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(form) as Record<string, string>;
    try {
      await apiPost(mode === "login" ? "/api/auth/login" : "/api/auth/register", body);
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{mode === "login" ? "Entrar" : "Criar conta"}</CardTitle>
        <CardDescription>
          {mode === "login"
            ? "Acesse seu painel financeiro"
            : "Comece a controlar suas finanças PF e PJ"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          {mode === "register" && (
            <Field label="Nome" htmlFor="name" required>
              <Input id="name" name="name" placeholder="Seu nome" required autoComplete="name" />
            </Field>
          )}
          <Field label="E-mail" htmlFor="email" required>
            <Input id="email" name="email" type="email" placeholder="voce@email.com" required autoComplete="email" />
          </Field>
          <Field label="Senha" htmlFor="password" required>
            <Input id="password" name="password" type="password" placeholder="••••••••" required minLength={6} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </Field>

          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading && <Spinner />}
            {mode === "login" ? "Entrar" : "Criar conta"}
          </Button>
        </form>

        {mode === "login" && (
          <div className="mt-4 rounded-md border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground">
            <strong>Demo:</strong> demo@financas.app · senha <strong>demo123</strong>
          </div>
        )}

        <p className="mt-4 text-center text-sm text-muted-foreground">
          {mode === "login" ? (
            <>
              Não tem conta?{" "}
              <Link href="/register" className="font-medium text-primary hover:underline">
                Cadastre-se
              </Link>
            </>
          ) : (
            <>
              Já tem conta?{" "}
              <Link href="/login" className="font-medium text-primary hover:underline">
                Entrar
              </Link>
            </>
          )}
        </p>
      </CardContent>
    </Card>
  );
}
