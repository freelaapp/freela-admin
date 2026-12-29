import { act, renderHook, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it, vi } from "vitest";

import { useColumnPages, type CardsPage } from "./use-column-pages";

type Card = { id: string };
const page = (ids: string[], nextCursor: string | null): CardsPage<Card> => ({
  data: ids.map((id) => ({ id })),
  page: { limit: 2, nextCursor },
});
const column = (ids: string[], count: number, nextCursor: string | null) => ({
  stage: "A",
  title: "A",
  count,
  cards: ids.map((id) => ({ id })),
  nextCursor,
});

function setup(fetchCards: (stage: string, cursor: string) => Promise<CardsPage<Card>>, onStale = vi.fn()) {
  const first = { columns: [column(["1", "2"], 5, "c2")], updatedAt: 1, boardKey: ["x"] };
  return renderHook((props: typeof first) => useColumnPages({ ...props, fetchCards, onStale }), {
    initialProps: first,
  });
}
const ids = (result: { current: { columns: { cards: Card[] }[] } }) => result.current.columns[0].cards.map((c) => c.id);

describe("useColumnPages", () => {
  it("carrega mais a partir do cursor da coluna, sem repetir cartão", async () => {
    const fetchCards = vi.fn(async (_s: string, cursor: string) =>
      cursor === "c2" ? page(["2", "3"], "c4") : page(["4", "5"], null),
    );
    const { result } = setup(fetchCards);
    expect(result.current.more("A").hasMore).toBe(true);
    act(() => result.current.loadMore("A"));
    await waitFor(() => expect(ids(result)).toEqual(["1", "2", "3"]));
    act(() => result.current.loadMore("A"));
    await waitFor(() => expect(ids(result)).toEqual(["1", "2", "3", "4", "5"]));
    expect(result.current.more("A").hasMore).toBe(false);
  });

  it("quando o quadro é relido, as páginas abertas continuam abertas e vêm de novo", async () => {
    let round = 1;
    const fetchCards = vi.fn(async () => page(round === 1 ? ["3", "4"] : ["3", "9"], "c4"));
    const { result, rerender } = setup(fetchCards);
    act(() => result.current.loadMore("A"));
    await waitFor(() => expect(ids(result)).toEqual(["1", "2", "3", "4"]));
    round = 2;
    rerender({ columns: [column(["1", "2"], 5, "c2b")], updatedAt: 2, boardKey: ["x"] });
    await waitFor(() => expect(ids(result)).toEqual(["1", "2", "3", "9"]));
    expect(fetchCards).toHaveBeenLastCalledWith("A", "c2b");
  });

  it("outro quadro (filtro novo) esquece o que foi carregado", async () => {
    const { result, rerender } = setup(async () => page(["3"], null));
    act(() => result.current.loadMore("A"));
    await waitFor(() => expect(ids(result)).toEqual(["1", "2", "3"]));
    rerender({ columns: [column(["1", "2"], 5, "c2")], updatedAt: 1, boardKey: ["y"] });
    expect(ids(result)).toEqual(["1", "2"]);
  });

  it("falha mostra 'tentar de novo'; cursor vencido volta ao começo e relê o quadro", async () => {
    const stale = new AxiosError("400", undefined, undefined, undefined, {
      status: 400,
      statusText: "",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { error: { code: "INVALID_CURSOR", message: "x" } },
    });
    let error: Error = new Error("rede");
    const onStale = vi.fn();
    const { result } = setup(async () => Promise.reject(error), onStale);
    act(() => result.current.loadMore("A"));
    await waitFor(() => expect(result.current.more("A").failed).toBe(true));
    expect(onStale).not.toHaveBeenCalled();
    error = stale;
    act(() => result.current.loadMore("A"));
    await waitFor(() => expect(onStale).toHaveBeenCalled());
    expect(result.current.more("A")).toMatchObject({ failed: false, loading: false, hasMore: true });
  });
});
