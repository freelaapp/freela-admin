import { useRef } from "react";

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

export interface GroupedRows<Row> {
  rows: Row[];
  /** Vagas com resposta. `null` = a lista não foi pedida por vaga. */
  ids: string[] | null;
  /** Vagas dos grupos que falharam. */
  failedIds: string[];
}

/** Um grupo que falha não derruba os outros. Falhando todos, o erro sobe (o react-query tenta de novo). */
export async function readByGroups<Row>(
  groups: string[][],
  read: (group: string[]) => Promise<{ rows: Row[]; ids: string[] }>,
): Promise<GroupedRows<Row>> {
  const replies = await Promise.allSettled(groups.map(read));
  const failure = replies.find((r) => r.status === "rejected");
  if (failure && replies.every((r) => r.status === "rejected")) throw failure.reason;
  const ok = replies.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  return {
    rows: ok.flatMap((r) => r.rows),
    ids: ok.flatMap((r) => r.ids),
    failedIds: groups.flatMap((group, i) => (replies[i].status === "rejected" ? group : [])),
  };
}

/** Junta o que acabou de chegar com o que já se sabia das vagas que falharam desta vez. */
export function useKnownRows<Row extends { vacancyId: string }>(query: {
  data: GroupedRows<Row> | undefined;
  isError: boolean;
  isPlaceholderData: boolean;
}) {
  const known = useRef<GroupedRows<Row> | undefined>(undefined);
  const { data } = query;
  let current = data ?? (query.isError ? known.current : undefined);
  if (data?.failedIds.length && known.current) {
    const failed = new Set(data.failedIds);
    current = {
      ...data,
      rows: [...data.rows, ...known.current.rows.filter((r) => failed.has(r.vacancyId))],
      ids: data.ids && [...data.ids, ...(known.current.ids ?? []).filter((id) => failed.has(id))],
    };
  }
  if (data && !query.isPlaceholderData) known.current = current;
  return { current, known, failed: query.isError || !!data?.failedIds.length };
}
