import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => http,
}));

import { listContestedInfractions, resolveInfraction } from "./infractions-api";

const raw = {
  id: "inf-1",
  status: "CONTESTED",
  description: "Não compareceu",
  pointsLost: 5,
  contestedAt: "2026-12-14T15:00:00.000Z",
  justification: "avisei",
  vacancy: { id: "v", title: "Garçom", companyName: "Bar", startsAt: "2026-12-12T22:00:00.000Z" },
  inOccurrenceQueue: false,
  providerGlobal: {
    id: "pg",
    user: { email: "a@b.test", phone: null, profile: { name: "Ana", phone: "1199" } },
  },
};

describe("infractions-api", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lê a lista, o total e a chave do aviso", async () => {
    http.get.mockResolvedValue({
      data: { data: [raw, { semId: true }], meta: { total: 47, notifiesProvider: false } },
    });

    const result = await listContestedInfractions();

    expect(http.get).toHaveBeenCalledWith("/infractions", {
      params: { status: "CONTESTED", limit: 100 },
    });
    expect(result).toMatchObject({ total: 47, notifiesProvider: false, unreadable: 1 });
    expect(result.items[0]).toMatchObject({
      name: "Ana",
      phone: "1199",
      points: 5,
      inOccurrenceQueue: false,
      vacancy: { title: "Garçom", companyName: "Bar" },
    });
  });

  it("API antiga: sem meta, sem vaga e sem fila, nada é inventado; os pontos que valem vencem", async () => {
    const old: Partial<typeof raw> = { ...raw };
    delete old.vacancy;
    delete old.inOccurrenceQueue;
    http.get.mockResolvedValue({ data: { data: [{ ...old, effectivePoints: 0 }] } });

    const result = await listContestedInfractions();

    expect(result).toMatchObject({ total: null, notifiesProvider: null });
    expect(result.items[0].points).toBe(0);
    expect(result.items[0].vacancy).toBeUndefined();
    expect(result.items[0].inOccurrenceQueue).toBeNull();
  });

  it("data que não é lista é erro", async () => {
    http.get.mockResolvedValue({ data: {} });
    await expect(listContestedInfractions()).rejects.toThrow();
  });

  it("responder manda a decisão e devolve a situação", async () => {
    http.post.mockResolvedValue({ data: { data: { id: "inf/1", status: "RESOLVED" } } });

    await expect(
      resolveInfraction("inf/1", { decision: "RESOLVED", note: "conferido aqui" }),
    ).resolves.toEqual({ status: "RESOLVED" });
    expect(http.post).toHaveBeenCalledWith("/infractions/inf%2F1/resolve", {
      decision: "RESOLVED",
      note: "conferido aqui",
    });
  });
});
