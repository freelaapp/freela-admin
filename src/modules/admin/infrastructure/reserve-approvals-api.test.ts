import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => http,
}));

import {
  approveReserveRequest,
  listReserveApprovals,
  reserveApprovalOptions,
} from "./reserve-approvals-api";

describe("reserve-approvals-api (F2, E6)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lista os pedidos da vaga com quem pode autorizar", async () => {
    http.get.mockResolvedValue({
      data: {
        data: {
          requests: [{ requestId: "q1", version: 2 }],
          policy: null,
          authorizers: [{ userId: "u1", name: "Carla Mendes", role: "OWNER" }],
        },
      },
    });
    const view = await listReserveApprovals("v1");
    expect(http.get).toHaveBeenCalledWith("/vacancies/v1/reserve-approvals");
    expect(view.authorizers[0].name).toBe("Carla Mendes");
    expect(view.requests).toHaveLength(1);
  });

  it("campo ausente (API sem a chave nova): listas vazias, nada quebra", async () => {
    http.get.mockResolvedValue({ data: { data: {} } });
    const view = await listReserveApprovals("v1");
    expect(view.requests).toEqual([]);
    expect(view.authorizers).toEqual([]);
  });

  it("lê as opções do 'Escolher outra pessoa'", async () => {
    http.get.mockResolvedValue({
      data: { data: { requestId: "q1", version: 2, items: [{ candidacyId: "c1" }] } },
    });
    const out = await reserveApprovalOptions("v1", "q1");
    expect(http.get).toHaveBeenCalledWith(
      "/vacancies/v1/reserve-approvals/q1/options",
    );
    expect(out.items).toHaveLength(1);
  });

  it("opções ausentes: lista vazia", async () => {
    http.get.mockResolvedValue({ data: { data: {} } });
    const out = await reserveApprovalOptions("v1", "q1");
    expect(out.items).toEqual([]);
  });

  it("aprova em nome da empresa, com o corpo do contrato", async () => {
    http.post.mockResolvedValue({
      data: { data: { requestId: "q1", status: "APPROVED", caseClosed: true } },
    });
    const body = {
      version: 2,
      candidacyId: null,
      authorizedByUserId: "u1",
      authorizedByName: null,
      channel: "CALL" as const,
      authorizedAt: "2026-11-24T17:35:00.000Z",
      note: "Carla disse que pode chamar o Bruno",
    };
    const out = await approveReserveRequest("v1", "q1", body);
    expect(http.post).toHaveBeenCalledWith(
      "/vacancies/v1/reserve-approvals/q1/approve",
      body,
    );
    expect(out.caseClosed).toBe(true);
  });
});
