// Rótulos PT-BR usados pelo módulo de classificação.
// Reexporta os mapas oficiais de constants.ts e adiciona os que faltam
// (constants.ts não define um mapa para o status de Projeto).
export {
  CATEGORY_KINDS,
  RULE_MATCH_FIELDS,
  RULE_OPERATORS,
  type CategoryKind,
  type RuleMatchField,
  type RuleOperator,
} from "@/lib/constants";

/** Status de projeto: "ACTIVE" | "DONE" | "ARCHIVED" (ver projectSchema). */
export const PROJECT_STATUSES_FALLBACK: Record<string, string> = {
  ACTIVE: "Ativo",
  DONE: "Concluído",
  ARCHIVED: "Arquivado",
};
