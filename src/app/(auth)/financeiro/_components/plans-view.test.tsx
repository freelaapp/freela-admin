import React from "react";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const getPlansFinance = vi.hoisted(() => vi.fn());
vi.mock("@/modules/admin/infrastructure/plans-finance-api", () => ({ getPlansFinance }));

import { PlansView } from "./plans-view";

const DATA = {
  period: { from: null, to: null },
  received: { amountInCents: 66790, count: 3, byPlan: [{ planCode: "ENTERPRISE", kind: "UPGRADE", count: 2, amountInCents: 59800 }] },
  paidNotActivated: { count: 1, amountInCents: 29900, items: [{ chargeId: "c9", storeId: "s9", storeName: "Loja Z", planCode: "ENTERPRISE", status: "EXPIRED", amountInCents: 29900, correlationId: "subscription-venc", paidAt: "2026-11-25T12:00:00Z" }] },
  contracted: { amountInCents: 36890, stores: 2 },
  expiringSoonCount: 1,
  expiredCount: 1,
  storesByPlan: [{ planCode: "ENTERPRISE", planName: "Grandes Redes", monthlyPriceInCents: 29900, stores: 3, active: 2, pastDue: 1, suspended: 0, cancelled: 0 }],
  upcoming: [
    { subscriptionId: "a", storeId: "s1", storeName: "Loja A", planCode: "VIP", monthlyPriceInCents: 6990, status: "ACTIVE", currentPeriodStart: "2026-10-30T12:00:00Z", currentPeriodEnd: "2026-11-29T12:00:00Z", daysLeft: 3, expired: false, expiringSoon: true, cancelAtPeriodEnd: false, scheduledPlanCode: "ENTERPRISE", courtesyUntil: null, lastPaidAt: null },
  ],
  truncated: false,
  formulas: { received: "F-recebido", contracted: "F-contratada", storesByPlan: "F-lojas", upcoming: "F-venc", paidNotActivated: "F-sem-ativar" },
};

describe("PlansView", () => {
  it("mostra receita, lojas por plano e vencimentos, com a conta de cada número", async () => {
    getPlansFinance.mockResolvedValue(DATA);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PlansView range={{ from: "2026-11-01", to: "2026-11-30" }} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Recebido no período")).toBeInTheDocument();
    expect(screen.getByText(/F-recebido/)).toBeInTheDocument();
    // Nome do plano pelo rótulo do admin, mesmo com a API ainda dizendo "Grandes Redes".
    expect(screen.getByText("Premium")).toBeInTheDocument();
    expect(screen.queryByText("Grandes Redes")).not.toBeInTheDocument();
    expect(screen.getByText(/Premium · troca de plano \(2\)/)).toBeInTheDocument();
    expect(screen.getByText(/Vip → Premium/)).toBeInTheDocument();
    expect(screen.getByText("Loja A")).toBeInTheDocument();
    expect(screen.getByText("Vence em 3 d")).toBeInTheDocument();
    // Pix pago em cobrança vencida: dinheiro que entrou, plano não ativado, fora do Recebido.
    expect(screen.getByText(/Pix de plano pago sem o plano ativado: 1/)).toBeInTheDocument();
    expect(screen.getByText(/Loja Z · Premium \(cobrança vencida\)/)).toBeInTheDocument();
    expect(getPlansFinance).toHaveBeenCalledWith({ from: "2026-11-01", to: "2026-11-30" });
  });
});
