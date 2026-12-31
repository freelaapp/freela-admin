import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => http,
}));

import { assignPlan } from "./subscriptions-api";

beforeEach(() => vi.clearAllMocks());

describe("assignPlan", () => {
  it("sem dizer nada: o pedido de sempre, na hora", async () => {
    http.patch.mockResolvedValue({ data: { data: { scheduledPlanCode: "FREE" } } });
    const result = await assignPlan("s1", "FREE");
    expect(http.patch).toHaveBeenCalledWith("/s1", { planCode: "FREE", immediate: true });
    expect(result).toEqual({ cancelledPendingCharges: 0, cancelledRenewalCharges: 0, cardStopped: false });
  });

  it("agendar: manda immediate false e diz que ficou agendada quando a API confirma", async () => {
    http.patch.mockResolvedValue({ data: { data: { planCode: "ENTERPRISE", scheduledPlanCode: "FREE" } } });
    const result = await assignPlan("s1", "FREE", false);
    expect(http.patch).toHaveBeenCalledWith("/s1", { planCode: "FREE", immediate: false });
    expect(result.scheduled).toBe(true);
  });

  it("agendar sem troca agendada na resposta: não diz que agendou", async () => {
    http.patch.mockResolvedValue({ data: { data: { planCode: "FREE", scheduledPlanCode: null } } });
    expect((await assignPlan("s1", "FREE", false)).scheduled).toBeUndefined();
  });

  it("tabela nova: o motivo vai no corpo", async () => {
    http.patch.mockResolvedValue({ data: { data: { planCode: "PREMIUM_30", scheduledPlanCode: null } } });
    await assignPlan("s1", "PREMIUM_30", true, "A empresa pediu");
    expect(http.patch).toHaveBeenCalledWith("/s1", {
      planCode: "PREMIUM_30",
      immediate: true,
      reason: "A empresa pediu",
    });
  });
});
