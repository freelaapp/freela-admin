/** Códigos por pedido (o teto da API). */
const PER_REQUEST = 100;
/** Acima disto a tela pede a lista de sempre: dezenas de pedidos esbarrariam no limite por minuto. */
const MAX_IDS = 500;

export interface VacancyIdGroups {
  /** Sem repetidos e em ordem: serve de chave do cache. */
  ids: string[];
  groups: string[][];
}

/** `null` = pedir sem filtrar por vaga. */
export function vacancyIdGroups(vacancyIds: readonly string[] | undefined): VacancyIdGroups | null {
  if (!vacancyIds) return null;
  const ids = [...new Set(vacancyIds)].filter(Boolean).sort();
  if (ids.length > MAX_IDS) return null;
  const groups = Array.from({ length: Math.ceil(ids.length / PER_REQUEST) }, (_, i) =>
    ids.slice(i * PER_REQUEST, (i + 1) * PER_REQUEST),
  );
  return { ids, groups };
}
