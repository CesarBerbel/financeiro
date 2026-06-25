"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Plus, Pencil, Trash2, FolderTree, Tag as TagIcon, Building2, Briefcase, Wand2,
} from "lucide-react";
import {
  Button, Card, CardContent, Modal, Input, Select, Field, Textarea, Badge, Spinner,
  optionsFromMap, EmptyState,
} from "@/components/ui";
import { apiPost, apiPatch, apiDelete } from "@/lib/client";
import {
  CATEGORY_KINDS, PROJECT_STATUSES_FALLBACK, RULE_MATCH_FIELDS, RULE_OPERATORS,
  type CategoryKind, type RuleMatchField, type RuleOperator,
} from "./labels";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
//  Tipos (já serializados: Decimal->number, Date->string)
// ---------------------------------------------------------------------------
export interface CategoryRow {
  id: string;
  entityId: string;
  name: string;
  kind: string;
  parentId: string | null;
  color: string;
  icon: string | null;
  isSystem: boolean;
  parent: { id: string; name: string } | null;
  children: { id: string; name: string }[];
}
export interface TagRow {
  id: string;
  name: string;
  color: string;
}
export interface CostCenterRow {
  id: string;
  name: string;
  code: string | null;
}
export interface ProjectRow {
  id: string;
  name: string;
  code: string | null;
  status: string;
}
export interface RuleRow {
  id: string;
  name: string;
  matchField: string;
  operator: string;
  value: string;
  setCategoryId: string | null;
  setCostCenterId: string | null;
  setProjectId: string | null;
  setTags: string | null;
  priority: number;
  active: boolean;
}

type TabKey = "categories" | "tags" | "cost-centers" | "projects" | "rules";

const TABS: { key: TabKey; label: string; icon: React.ElementType }[] = [
  { key: "categories", label: "Categorias", icon: FolderTree },
  { key: "tags", label: "Tags", icon: TagIcon },
  { key: "cost-centers", label: "Centros de custo", icon: Building2 },
  { key: "projects", label: "Projetos", icon: Briefcase },
  { key: "rules", label: "Regras automáticas", icon: Wand2 },
];

export function ClassificationManager({
  entityId, canWrite, categories, tags, costCenters, projects, rules,
}: {
  entityId: string;
  canWrite: boolean;
  categories: CategoryRow[];
  tags: TagRow[];
  costCenters: CostCenterRow[];
  projects: ProjectRow[];
  rules: RuleRow[];
}) {
  const [tab, setTab] = React.useState<TabKey>("categories");

  return (
    <div className="mt-2 space-y-4">
      <div className="flex flex-wrap gap-1 border-b">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                "flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "categories" && (
        <CategoriesTab entityId={entityId} canWrite={canWrite} categories={categories} />
      )}
      {tab === "tags" && <TagsTab entityId={entityId} canWrite={canWrite} tags={tags} />}
      {tab === "cost-centers" && (
        <CostCentersTab entityId={entityId} canWrite={canWrite} costCenters={costCenters} />
      )}
      {tab === "projects" && <ProjectsTab entityId={entityId} canWrite={canWrite} projects={projects} />}
      {tab === "rules" && (
        <RulesTab
          entityId={entityId}
          canWrite={canWrite}
          rules={rules}
          categories={categories}
          costCenters={costCenters}
          projects={projects}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
//  Cabeçalho de aba (botão "Novo")
// ---------------------------------------------------------------------------
function TabActions({ canWrite, label, onNew }: { canWrite: boolean; label: string; onNew: () => void }) {
  if (!canWrite) return null;
  return (
    <div className="flex justify-end">
      <Button onClick={onNew}>
        <Plus className="h-4 w-4" /> {label}
      </Button>
    </div>
  );
}

function ColorDot({ color }: { color: string }) {
  return (
    <span
      className="inline-block h-3 w-3 shrink-0 rounded-full border border-border/40"
      style={{ backgroundColor: color }}
      aria-hidden
    />
  );
}

function RowActions({
  canWrite, onEdit, onRemove, busy,
}: {
  canWrite: boolean;
  onEdit: () => void;
  onRemove: () => void;
  busy: boolean;
}) {
  if (!canWrite) return null;
  return (
    <div className="flex shrink-0 gap-1">
      <Button variant="ghost" size="sm" onClick={onEdit}>
        <Pencil className="h-3.5 w-3.5" /> Editar
      </Button>
      <Button variant="ghost" size="sm" className="text-destructive" onClick={onRemove} disabled={busy}>
        {busy ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />} Excluir
      </Button>
    </div>
  );
}

// ===========================================================================
//  ABA: CATEGORIAS
// ===========================================================================
function CategoriesTab({
  entityId, canWrite, categories,
}: {
  entityId: string;
  canWrite: boolean;
  categories: CategoryRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CategoryRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const roots = categories.filter((c) => !c.parentId);
  const childrenOf = (id: string) => categories.filter((c) => c.parentId === id);

  function openNew() {
    setEditing(null);
    setOpen(true);
  }

  async function remove(cat: CategoryRow) {
    if (!confirm(`Excluir a categoria "${cat.name}"? Os lançamentos vinculados ficarão sem categoria.`)) return;
    setBusyId(cat.id);
    try {
      await apiDelete(`/api/categories/${cat.id}`);
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  function renderCategory(cat: CategoryRow, depth: number) {
    const subs = childrenOf(cat.id);
    return (
      <React.Fragment key={cat.id}>
        <div
          className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2"
          style={{ marginLeft: depth * 20 }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <ColorDot color={cat.color} />
            <div className="min-w-0">
              <p className="truncate font-medium leading-tight">
                {cat.icon ? `${cat.icon} ` : ""}
                {cat.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {CATEGORY_KINDS[cat.kind as CategoryKind] ?? cat.kind}
                {cat.parent ? ` · em ${cat.parent.name}` : ""}
              </p>
            </div>
            {cat.isSystem && <Badge variant="muted">Sistema</Badge>}
          </div>
          <RowActions
            canWrite={canWrite}
            busy={busyId === cat.id}
            onEdit={() => {
              setEditing(cat);
              setOpen(true);
            }}
            onRemove={() => remove(cat)}
          />
        </div>
        {subs.map((sub) => renderCategory(sub, depth + 1))}
      </React.Fragment>
    );
  }

  return (
    <div className="space-y-3">
      <TabActions canWrite={canWrite} label="Nova categoria" onNew={openNew} />

      {categories.length === 0 ? (
        <EmptyState
          icon={<FolderTree className="h-10 w-10" />}
          title="Nenhuma categoria cadastrada"
          description="Crie categorias e subcategorias para organizar receitas e despesas."
          action={canWrite ? <Button onClick={openNew}><Plus className="h-4 w-4" /> Nova categoria</Button> : undefined}
        />
      ) : (
        <div className="space-y-2">{roots.map((c) => renderCategory(c, 0))}</div>
      )}

      {open && (
        <CategoryFormModal
          entityId={entityId}
          category={editing}
          categories={categories}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function CategoryFormModal({
  entityId, category, categories, onClose, onSaved,
}: {
  entityId: string;
  category: CategoryRow | null;
  categories: CategoryRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [color, setColor] = React.useState(category?.color ?? "#64748b");

  // candidatos a pai: todas exceto a própria categoria e suas descendentes diretas
  const parentOptions = categories.filter((c) => c.id !== category?.id && c.parentId !== category?.id);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;
    if (body.parentId === "") body.parentId = null;
    if (body.icon === "") body.icon = null;
    try {
      if (category) {
        await apiPatch(`/api/categories/${category.id}`, body);
      } else {
        await apiPost("/api/categories", body);
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={category ? "Editar categoria" : "Nova categoria"} description="Categorias podem ter subcategorias (pai > filho).">
      <form id="category-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" required>
          <Input name="name" defaultValue={category?.name} required placeholder="Ex.: Alimentação, Salário" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo" required>
            <Select name="kind" defaultValue={category?.kind ?? "BOTH"}>
              {optionsFromMap(CATEGORY_KINDS)}
            </Select>
          </Field>
          <Field label="Categoria-pai" hint="Opcional (subcategoria)">
            <Select name="parentId" defaultValue={category?.parentId ?? ""}>
              <option value="">— Nenhuma (categoria raiz)</option>
              {parentOptions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Cor">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-card"
                aria-label="Cor"
              />
              <Input name="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </div>
          </Field>
          <Field label="Ícone (emoji)" hint="Opcional">
            <Input name="icon" defaultValue={category?.icon ?? ""} placeholder="🍔" />
          </Field>
        </div>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="category-form" disabled={loading}>
          {loading && <Spinner />} {category ? "Salvar" : "Criar categoria"}
        </Button>
      </div>
    </Modal>
  );
}

// ===========================================================================
//  ABA: TAGS
// ===========================================================================
function TagsTab({
  entityId, canWrite, tags,
}: {
  entityId: string;
  canWrite: boolean;
  tags: TagRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TagRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function remove(tag: TagRow) {
    if (!confirm(`Excluir a tag "${tag.name}"? Ela será desvinculada dos lançamentos.`)) return;
    setBusyId(tag.id);
    try {
      await apiDelete(`/api/tags/${tag.id}`);
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      <TabActions canWrite={canWrite} label="Nova tag" onNew={() => { setEditing(null); setOpen(true); }} />

      {tags.length === 0 ? (
        <EmptyState
          icon={<TagIcon className="h-10 w-10" />}
          title="Nenhuma tag cadastrada"
          description="Tags ajudam a marcar lançamentos com etiquetas coloridas."
          action={canWrite ? <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="h-4 w-4" /> Nova tag</Button> : undefined}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <div
              key={tag.id}
              className="flex items-center gap-2 rounded-full border bg-card py-1 pl-3 pr-1.5"
            >
              <ColorDot color={tag.color} />
              <span className="text-sm font-medium">{tag.name}</span>
              {canWrite && (
                <span className="flex items-center">
                  <button
                    type="button"
                    onClick={() => { setEditing(tag); setOpen(true); }}
                    className="rounded p-1 text-muted-foreground hover:text-foreground"
                    aria-label="Editar"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(tag)}
                    disabled={busyId === tag.id}
                    className="rounded p-1 text-muted-foreground hover:text-destructive"
                    aria-label="Excluir"
                  >
                    {busyId === tag.id ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}
                  </button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {open && (
        <TagFormModal
          entityId={entityId}
          tag={editing}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

function TagFormModal({
  entityId, tag, onClose, onSaved,
}: {
  entityId: string;
  tag: TagRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [color, setColor] = React.useState(tag?.color ?? "#64748b");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;
    try {
      if (tag) {
        await apiPatch(`/api/tags/${tag.id}`, body);
      } else {
        await apiPost("/api/tags", body);
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={tag ? "Editar tag" : "Nova tag"} description="Etiquetas coloridas para marcar lançamentos.">
      <form id="tag-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" required>
          <Input name="name" defaultValue={tag?.name} required placeholder="Ex.: Viagem, Dedutível" />
        </Field>
        <Field label="Cor">
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-card"
              aria-label="Cor"
            />
            <Input name="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </div>
        </Field>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="tag-form" disabled={loading}>
          {loading && <Spinner />} {tag ? "Salvar" : "Criar tag"}
        </Button>
      </div>
    </Modal>
  );
}

// ===========================================================================
//  ABA: CENTROS DE CUSTO
// ===========================================================================
function CostCentersTab({
  entityId, canWrite, costCenters,
}: {
  entityId: string;
  canWrite: boolean;
  costCenters: CostCenterRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CostCenterRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function remove(cc: CostCenterRow) {
    if (!confirm(`Excluir o centro de custo "${cc.name}"? Os lançamentos vinculados serão desvinculados.`)) return;
    setBusyId(cc.id);
    try {
      await apiDelete(`/api/cost-centers/${cc.id}`);
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      <TabActions canWrite={canWrite} label="Novo centro de custo" onNew={() => { setEditing(null); setOpen(true); }} />

      {costCenters.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-10 w-10" />}
          title="Nenhum centro de custo"
          description="Centros de custo agrupam despesas por área ou departamento."
          action={canWrite ? <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="h-4 w-4" /> Novo centro de custo</Button> : undefined}
        />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {costCenters.map((cc) => (
            <Card key={cc.id}>
              <CardContent className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium leading-tight">{cc.name}</p>
                  {cc.code && <p className="text-xs text-muted-foreground">Código: {cc.code}</p>}
                </div>
                <RowActions
                  canWrite={canWrite}
                  busy={busyId === cc.id}
                  onEdit={() => { setEditing(cc); setOpen(true); }}
                  onRemove={() => remove(cc)}
                />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {open && (
        <CostCenterFormModal
          entityId={entityId}
          costCenter={editing}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

function CostCenterFormModal({
  entityId, costCenter, onClose, onSaved,
}: {
  entityId: string;
  costCenter: CostCenterRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;
    if (body.code === "") body.code = null;
    try {
      if (costCenter) {
        await apiPatch(`/api/cost-centers/${costCenter.id}`, body);
      } else {
        await apiPost("/api/cost-centers", body);
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={costCenter ? "Editar centro de custo" : "Novo centro de custo"} description="Agrupe despesas por área, setor ou departamento.">
      <form id="cost-center-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" required>
          <Input name="name" defaultValue={costCenter?.name} required placeholder="Ex.: Marketing, Operações" />
        </Field>
        <Field label="Código" hint="Opcional">
          <Input name="code" defaultValue={costCenter?.code ?? ""} placeholder="Ex.: CC-001" />
        </Field>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="cost-center-form" disabled={loading}>
          {loading && <Spinner />} {costCenter ? "Salvar" : "Criar"}
        </Button>
      </div>
    </Modal>
  );
}

// ===========================================================================
//  ABA: PROJETOS
// ===========================================================================
function ProjectsTab({
  entityId, canWrite, projects,
}: {
  entityId: string;
  canWrite: boolean;
  projects: ProjectRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ProjectRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function remove(p: ProjectRow) {
    if (!confirm(`Excluir o projeto "${p.name}"? Os lançamentos vinculados serão desvinculados.`)) return;
    setBusyId(p.id);
    try {
      await apiDelete(`/api/projects/${p.id}`);
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const statusVariant = (s: string) =>
    s === "ACTIVE" ? "success" : s === "DONE" ? "secondary" : "muted";

  return (
    <div className="space-y-3">
      <TabActions canWrite={canWrite} label="Novo projeto" onNew={() => { setEditing(null); setOpen(true); }} />

      {projects.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-10 w-10" />}
          title="Nenhum projeto"
          description="Projetos permitem acompanhar receitas e despesas de iniciativas específicas."
          action={canWrite ? <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="h-4 w-4" /> Novo projeto</Button> : undefined}
        />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {projects.map((p) => (
            <Card key={p.id}>
              <CardContent className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium leading-tight">{p.name}</p>
                  {p.code && <p className="text-xs text-muted-foreground">Código: {p.code}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={statusVariant(p.status)}>
                    {PROJECT_STATUSES_FALLBACK[p.status] ?? p.status}
                  </Badge>
                  <RowActions
                    canWrite={canWrite}
                    busy={busyId === p.id}
                    onEdit={() => { setEditing(p); setOpen(true); }}
                    onRemove={() => remove(p)}
                  />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {open && (
        <ProjectFormModal
          entityId={entityId}
          project={editing}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

function ProjectFormModal({
  entityId, project, onClose, onSaved,
}: {
  entityId: string;
  project: ProjectRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;
    if (body.code === "") body.code = null;
    try {
      if (project) {
        await apiPatch(`/api/projects/${project.id}`, body);
      } else {
        await apiPost("/api/projects", body);
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={project ? "Editar projeto" : "Novo projeto"} description="Acompanhe finanças de iniciativas específicas.">
      <form id="project-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" required>
          <Input name="name" defaultValue={project?.name} required placeholder="Ex.: Reforma, Lançamento App" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Código" hint="Opcional">
            <Input name="code" defaultValue={project?.code ?? ""} placeholder="Ex.: PRJ-2026" />
          </Field>
          <Field label="Status">
            <Select name="status" defaultValue={project?.status ?? "ACTIVE"}>
              {optionsFromMap(PROJECT_STATUSES_FALLBACK)}
            </Select>
          </Field>
        </div>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="project-form" disabled={loading}>
          {loading && <Spinner />} {project ? "Salvar" : "Criar projeto"}
        </Button>
      </div>
    </Modal>
  );
}

// ===========================================================================
//  ABA: REGRAS AUTOMÁTICAS
// ===========================================================================
function RulesTab({
  entityId, canWrite, rules, categories, costCenters, projects,
}: {
  entityId: string;
  canWrite: boolean;
  rules: RuleRow[];
  categories: CategoryRow[];
  costCenters: CostCenterRow[];
  projects: ProjectRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<RuleRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name;
  const ccName = (id: string | null) => costCenters.find((c) => c.id === id)?.name;
  const projName = (id: string | null) => projects.find((p) => p.id === id)?.name;

  async function remove(rule: RuleRow) {
    if (!confirm(`Excluir a regra "${rule.name}"?`)) return;
    setBusyId(rule.id);
    try {
      await apiDelete(`/api/categorization-rules/${rule.id}`);
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleActive(rule: RuleRow) {
    setBusyId(rule.id);
    try {
      await apiPatch(`/api/categorization-rules/${rule.id}`, { active: !rule.active });
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      <TabActions canWrite={canWrite} label="Nova regra" onNew={() => { setEditing(null); setOpen(true); }} />

      {rules.length === 0 ? (
        <EmptyState
          icon={<Wand2 className="h-10 w-10" />}
          title="Nenhuma regra automática"
          description="Crie regras para categorizar lançamentos automaticamente conforme critérios."
          action={canWrite ? <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="h-4 w-4" /> Nova regra</Button> : undefined}
        />
      ) : (
        <div className="space-y-2">
          {rules.map((rule) => {
            const applied: string[] = [];
            if (rule.setCategoryId) applied.push(`Categoria: ${catName(rule.setCategoryId) ?? "—"}`);
            if (rule.setCostCenterId) applied.push(`Centro: ${ccName(rule.setCostCenterId) ?? "—"}`);
            if (rule.setProjectId) applied.push(`Projeto: ${projName(rule.setProjectId) ?? "—"}`);
            if (rule.setTags) applied.push(`Tags: ${rule.setTags}`);
            return (
              <Card key={rule.id} className={cn(!rule.active && "opacity-60")}>
                <CardContent className="flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{rule.name}</span>
                      <Badge variant="outline">Prioridade {rule.priority}</Badge>
                      <Badge variant={rule.active ? "success" : "muted"}>
                        {rule.active ? "Ativa" : "Inativa"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Se <strong>{RULE_MATCH_FIELDS[rule.matchField as RuleMatchField] ?? rule.matchField}</strong>{" "}
                      <strong>{(RULE_OPERATORS[rule.operator as RuleOperator] ?? rule.operator).toLowerCase()}</strong>{" "}
                      &quot;{rule.value}&quot;
                    </p>
                    {applied.length > 0 && (
                      <p className="text-xs text-muted-foreground">→ {applied.join(" · ")}</p>
                    )}
                  </div>
                  {canWrite && (
                    <div className="flex shrink-0 gap-1">
                      <Button variant="ghost" size="sm" onClick={() => toggleActive(rule)} disabled={busyId === rule.id}>
                        {rule.active ? "Desativar" : "Ativar"}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => { setEditing(rule); setOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" /> Editar
                      </Button>
                      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => remove(rule)} disabled={busyId === rule.id}>
                        {busyId === rule.id ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />} Excluir
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {open && (
        <RuleFormModal
          entityId={entityId}
          rule={editing}
          categories={categories}
          costCenters={costCenters}
          projects={projects}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

function RuleFormModal({
  entityId, rule, categories, costCenters, projects, onClose, onSaved,
}: {
  entityId: string;
  rule: RuleRow | null;
  categories: CategoryRow[];
  costCenters: CostCenterRow[];
  projects: ProjectRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    body.entityId = entityId;
    body.active = form.get("active") === "on";
    for (const k of ["setCategoryId", "setCostCenterId", "setProjectId", "setTags"]) {
      if (body[k] === "") body[k] = null;
    }
    try {
      if (rule) {
        await apiPatch(`/api/categorization-rules/${rule.id}`, body);
      } else {
        await apiPost("/api/categorization-rules", body);
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={rule ? "Editar regra" : "Nova regra automática"} description="Aplique classificação automaticamente quando um lançamento atender ao critério." className="max-w-xl">
      <form id="rule-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" required>
          <Input name="name" defaultValue={rule?.name} required placeholder="Ex.: Mercado → Alimentação" />
        </Field>

        <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
          <Field label="Campo" required>
            <Select name="matchField" defaultValue={rule?.matchField ?? "DESCRIPTION"}>
              {optionsFromMap(RULE_MATCH_FIELDS)}
            </Select>
          </Field>
          <Field label="Operador" required>
            <Select name="operator" defaultValue={rule?.operator ?? "CONTAINS"}>
              {optionsFromMap(RULE_OPERATORS)}
            </Select>
          </Field>
          <Field label="Valor" required>
            <Input name="value" defaultValue={rule?.value} required placeholder="texto / número" />
          </Field>
        </div>

        <p className="text-sm font-medium text-muted-foreground">Aplicar quando corresponder:</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Categoria">
            <Select name="setCategoryId" defaultValue={rule?.setCategoryId ?? ""}>
              <option value="">— Nenhuma</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.parent ? `${c.parent.name} > ${c.name}` : c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Centro de custo">
            <Select name="setCostCenterId" defaultValue={rule?.setCostCenterId ?? ""}>
              <option value="">— Nenhum</option>
              {costCenters.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Projeto">
            <Select name="setProjectId" defaultValue={rule?.setProjectId ?? ""}>
              <option value="">— Nenhum</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Tags" hint="Nomes separados por vírgula">
            <Input name="setTags" defaultValue={rule?.setTags ?? ""} placeholder="Ex.: Viagem, Dedutível" />
          </Field>
        </div>

        <div className="grid grid-cols-2 items-end gap-3">
          <Field label="Prioridade" hint="Menor = avaliada antes">
            <Input name="priority" type="number" step="1" defaultValue={rule?.priority ?? 100} />
          </Field>
          <Field label="">
            <label className="flex h-10 items-center gap-2 text-sm">
              <input type="checkbox" name="active" defaultChecked={rule?.active ?? true} className="h-4 w-4 rounded border-input" />
              Regra ativa
            </label>
          </Field>
        </div>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </form>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="rule-form" disabled={loading}>
          {loading && <Spinner />} {rule ? "Salvar" : "Criar regra"}
        </Button>
      </div>
    </Modal>
  );
}
