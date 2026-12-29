"use client";

/**
 * "Carregar mais" por coluna de um quadro. O quadro traz os primeiros cartões e o `nextCursor` de
 * cada coluna; o que foi carregado a mais fica aqui e é relido sempre que o quadro é relido, para
 * continuar aberto (e atualizado) depois da recarga automática ou de mover um cartão.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";

export interface CardsPage<Card> {
  data: Card[];
  page: { limit: number; nextCursor: string | null };
}

interface PagedColumn<Card> {
  stage: string;
  count: number;
  cards: Card[];
  /** Ausente quando a API manda a coluna inteira. */
  nextCursor?: string | null;
}

interface Extra<Card> {
  cards: Card[];
  nextCursor: string | null;
  pages: number;
  loading: boolean;
  failed: boolean;
}

const NONE: Record<string, never> = {};

export function useColumnPages<Card extends object, Col extends PagedColumn<Card>>({
  boardKey,
  columns,
  updatedAt,
  fetchCards,
  onStale,
  idOf = (card) => (card as { id: string }).id,
}: {
  /** Muda quando o quadro é outro (outra vaga, outro filtro): o que foi carregado é esquecido. */
  boardKey: readonly unknown[];
  columns: Col[];
  /** Quando o quadro foi lido pela última vez. */
  updatedAt: number;
  fetchCards: (stage: Col["stage"], cursor: string) => Promise<CardsPage<Card>>;
  /** O cursor deixou de valer: reler o quadro. */
  onStale: () => void;
  /** Identidade do cartão, quando ele não tem `id`. */
  idOf?: (card: Card) => string;
}) {
  const key = JSON.stringify(boardKey);
  const [state, setState] = useState<{ key: string; byStage: Record<string, Extra<Card>> }>({ key, byStage: {} });
  const byStage: Record<string, Extra<Card>> = state.key === key ? state.byStage : NONE;

  const latest = useRef({ key, columns, byStage, fetchCards, onStale });
  latest.current = { key, columns, byStage, fetchCards, onStale };
  // Só a leitura mais nova de cada coluna vale.
  const runs = useRef<Record<string, number>>({});

  function put(stage: string, extra: Extra<Card> | null) {
    const boardAtCall = latest.current.key;
    setState((previous) => {
      const next = { ...(previous.key === boardAtCall ? previous.byStage : {}) };
      if (extra) next[stage] = extra;
      else delete next[stage];
      return { key: boardAtCall, byStage: next };
    });
  }

  async function read(stage: Col["stage"], from: string | null, howMany: number, kept: Card[], keptPages: number) {
    const boardAtCall = latest.current.key;
    const run = (runs.current[stage] ?? 0) + 1;
    runs.current[stage] = run;
    const stale = () => runs.current[stage] !== run || latest.current.key !== boardAtCall;
    const before = latest.current.byStage[stage];
    const current: Extra<Card> = before ?? { cards: [], nextCursor: from, pages: 0, loading: false, failed: false };
    put(stage, { ...current, loading: true, failed: false });
    try {
      const cards = [...kept];
      let cursor = from;
      let pages = 0;
      while (pages < howMany && cursor) {
        const reply = await latest.current.fetchCards(stage, cursor);
        if (stale()) return;
        cards.push(...reply.data);
        cursor = reply.page.nextCursor;
        pages += 1;
      }
      put(stage, { cards, nextCursor: cursor, pages: keptPages + pages, loading: false, failed: false });
    } catch (error) {
      if (stale()) return;
      if (apiErrorOf(error).code === "INVALID_CURSOR") {
        put(stage, null);
        latest.current.onStale();
        return;
      }
      put(stage, { ...current, loading: false, failed: true });
    }
  }

  function loadMore(stage: Col["stage"]) {
    const extra = latest.current.byStage[stage];
    if (extra?.loading) return;
    const column = latest.current.columns.find((c) => c.stage === stage);
    const from = extra?.pages ? extra.nextCursor : (column?.nextCursor ?? null);
    void read(stage, from, 1, extra?.cards ?? [], extra?.pages ?? 0);
  }

  const seen = useRef(updatedAt);
  useEffect(() => {
    if (seen.current === updatedAt) return;
    seen.current = updatedAt;
    for (const column of latest.current.columns) {
      const extra = latest.current.byStage[column.stage];
      if (!extra || (!extra.pages && !extra.loading)) continue;
      void read(column.stage as Col["stage"], column.nextCursor ?? null, Math.max(extra.pages, 1), [], 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só a releitura do quadro dispara
  }, [updatedAt]);

  const merged = useMemo(() => {
    const onBoard = new Set(columns.flatMap((c) => c.cards.map(idOf)));
    return columns.map((column) => {
      const extra = byStage[column.stage];
      if (!extra?.cards.length) return column;
      const added = new Set<string>();
      const more = extra.cards.filter((card) => {
        const id = idOf(card);
        if (onBoard.has(id) || added.has(id)) return false;
        added.add(id);
        return true;
      });
      return { ...column, cards: [...column.cards, ...more] };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `idOf` não muda o resultado
  }, [columns, byStage]);

  function more(stage: Col["stage"]) {
    const extra = byStage[stage];
    const column = columns.find((c) => c.stage === stage);
    return {
      hasMore: Boolean(extra?.pages ? extra.nextCursor : column?.nextCursor),
      loading: extra?.loading ?? false,
      failed: extra?.failed ?? false,
    };
  }

  return { columns: merged, more, loadMore };
}
