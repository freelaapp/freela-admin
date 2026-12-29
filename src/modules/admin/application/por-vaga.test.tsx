import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ outreach: vi.fn(), ticks: vi.fn(), tick: vi.fn() }));
vi.mock("../infrastructure/vacancy-outreach-api", async (orig) => ({ ...(await orig<object>()), getVacancyOutreach: h.outreach }));
vi.mock("../infrastructure/support-checklist-api", async (orig) => ({
  ...(await orig<object>()),
  getSupportChecklist: h.ticks,
  tickSupportAction: h.tick,
}));

import { isRowNotBroadcast } from "../../../app/(auth)/jobs/_components/vacancy-display-status";
import { useSupportChecklist } from "./use-support-checklist";
import { useVacancyOutreach } from "./use-vacancy-outreach";

const wrapper = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
};
const ids = (n: number) => Array.from({ length: n }, (_, i) => `v${String(i).padStart(3, "0")}`);

describe("avisos e checklist só das vagas da tela", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.outreach.mockResolvedValue([]);
    h.ticks.mockResolvedValue([]);
    h.tick.mockReturnValue(new Promise(() => {}));
  });
  afterEach(cleanup);

  it("pede em grupos de 100 e sabe de quais vagas já tem resposta", async () => {
    const { result } = renderHook(() => useVacancyOutreach(ids(150)), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.respondidas?.size).toBe(150));
    expect(h.outreach.mock.calls.map((c) => c[0].length)).toEqual([100, 50]);
  });

  it("vaga sem resposta ainda não vira 'Não divulgada'", () => {
    const row = { id: "v1", bucket: "open" as never, raw: { groupBroadcastAt: null } };
    expect(isRowNotBroadcast(new Map(), row, new Set())).toBe(false);
  });

  it("sem vaga na tela não pede nada", async () => {
    renderHook(() => ({ a: useVacancyOutreach([]), c: useSupportChecklist(null, undefined, []) }), { wrapper: wrapper() });
    await act(async () => {});
    expect(h.outreach).not.toHaveBeenCalled();
    expect(h.ticks).not.toHaveBeenCalled();
  });

  it("acima de 500 vagas pede a lista de sempre", async () => {
    const { result } = renderHook(() => useVacancyOutreach(ids(501)), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(h.outreach.mock.calls).toEqual([[]]);
    expect(result.current.respondidas).toBeUndefined();
  });

  it("o tique dado na gaveta aparece também no quadro", async () => {
    const { result } = renderHook(
      () => ({ quadro: useSupportChecklist("eu", undefined, ["v1", "v2"]), gaveta: useSupportChecklist("eu", undefined, ["v1"]) }),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(h.ticks).toHaveBeenCalledTimes(2));
    await act(async () => {});
    act(() => result.current.gaveta.alternar("v1", "ligar"));
    await waitFor(() => expect(result.current.quadro.feitasDaVaga("v1").has("ligar")).toBe(true));
  });

  it("grupo que falha não derruba os outros: as vagas dele ficam sem resposta e a tela é avisada", async () => {
    h.outreach.mockImplementation(async (group: string[]) => {
      if (group[0] === "v100") throw new Error("rede");
      return [{ vacancyId: "v000", stage: "awaitingSelection", lastSentAt: "2026-12-01T12:00:00Z", sendCount: 1 }];
    });
    h.ticks.mockImplementation(async (group: string[]) => {
      if (group[0] === "v100") throw new Error("rede");
      return [{ vacancyId: "v000", actionId: "ligar", checkedAt: "2026-12-01T12:00:00Z", by: "eu" }];
    });
    const { result } = renderHook(
      () => ({ a: useVacancyOutreach(ids(150)), c: useSupportChecklist(null, undefined, ids(150)) }),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(result.current.a.respondidas?.size).toBe(100));
    expect(result.current.a.respondidas?.has("v100")).toBe(false);
    expect(result.current.a.enviados.size).toBe(1);
    expect(result.current.a.falhou).toBe(true);
    await waitFor(() => expect(result.current.c.falhou).toBe(true));
    expect(result.current.c.feitasDaVaga("v000").has("ligar")).toBe(true);
  });

  it("falha depois de uma leitura boa mantém o que já se sabia", async () => {
    h.outreach.mockResolvedValue([{ vacancyId: "v1", stage: "groupBroadcast", lastSentAt: null, sendCount: 0 }]);
    h.ticks.mockResolvedValue([{ vacancyId: "v1", actionId: "ligar", checkedAt: "2026-12-01T12:00:00Z", by: "eu" }]);
    const { result, rerender } = renderHook(
      (list: string[]) => ({ a: useVacancyOutreach(list), c: useSupportChecklist(null, undefined, list) }),
      { wrapper: wrapper(), initialProps: ["v1"] },
    );
    await waitFor(() => expect(result.current.a.respondidas?.has("v1")).toBe(true));
    await waitFor(() => expect(result.current.c.feitasDaVaga("v1").has("ligar")).toBe(true));
    h.outreach.mockRejectedValue(new Error("rede"));
    h.ticks.mockRejectedValue(new Error("rede"));
    rerender(["v1", "v2"]);
    await waitFor(() => expect(result.current.a.falhou).toBe(true));
    await waitFor(() => expect(result.current.c.falhou).toBe(true));
    expect(result.current.a.respondidas?.has("v1")).toBe(true);
    expect(result.current.a.respondidas?.has("v2")).toBe(false);
    expect(result.current.a.registros.size).toBe(1);
    expect(result.current.c.feitasDaVaga("v1").has("ligar")).toBe(true);
  });

  it("API antiga (responde vaga não pedida): o que não veio fica sem resposta", async () => {
    h.outreach.mockResolvedValue([
      { vacancyId: "v1", stage: "awaitingSelection", lastSentAt: "2026-12-01T12:00:00Z", sendCount: 1 },
      { vacancyId: "outra", stage: "awaitingSelection", lastSentAt: "2026-12-01T12:00:00Z", sendCount: 1 },
    ]);
    const { result } = renderHook(() => useVacancyOutreach(["v1", "v2"]), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect([...result.current.respondidas!]).toEqual(["v1"]);
  });
});
