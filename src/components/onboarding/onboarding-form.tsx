"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
  Button, Input, Select, Field, Spinner, optionsFromMap,
} from "@/components/ui";
import { apiPost } from "@/lib/client";
import { ENTITY_TYPES, TAX_ID_TYPES, CURRENCY_CATALOG } from "@/lib/constants";

export function OnboardingForm() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [type, setType] = React.useState("PF");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(form) as Record<string, string>;
    try {
      const entity = await apiPost<{ id: string }>("/api/entities", body);
      await apiPost("/api/context/entity", { entityId: entity.id });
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
        <CardTitle>Crie sua primeira entidade</CardTitle>
        <CardDescription>
          Uma entidade representa você (Pessoa Física) ou sua empresa (Pessoa Jurídica). Você poderá criar quantas quiser.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Tipo" required>
            <Select name="type" value={type} onChange={(e) => setType(e.target.value)}>
              {optionsFromMap(ENTITY_TYPES)}
            </Select>
          </Field>
          <Field label="Nome" required>
            <Input name="name" placeholder={type === "PJ" ? "Minha Empresa LTDA" : "Pessoa Física"} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo de documento">
              <Select name="taxIdType" defaultValue={type === "PJ" ? "CNPJ" : "CPF"}>
                {optionsFromMap(TAX_ID_TYPES)}
              </Select>
            </Field>
            <Field label="Documento">
              <Input name="taxId" placeholder={type === "PJ" ? "CNPJ" : "CPF"} />
            </Field>
          </div>
          <Field label="Moeda base" required hint="Moeda usada nos relatórios consolidados desta entidade.">
            <Select name="baseCurrency" defaultValue="BRL">
              {CURRENCY_CATALOG.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </Field>

          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading && <Spinner />} Criar entidade
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
