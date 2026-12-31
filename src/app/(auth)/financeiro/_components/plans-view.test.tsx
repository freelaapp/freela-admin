import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const getPlansFinance = vi.hoisted(() => vi.fn());
vi.mock("@/modules/admin/infrastructure/plans-finance-api", () => ({ getPlansFinance }));

const getOffers = vi.hoisted(() => vi.fn().mockResolvedValue(null));
vi.mock("@/modules/admin/infrastructure/offers-api", () => ({ getOffers }));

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

  it("(a) sem preços combinados (ou API anterior): a nota de sempre", async () => {
    getPlansFinance.mockResolvedValue({
      ...DATA,
      contracted: { amountInCents: 36890, catalogAmountInCents: 36890, stores: 2 },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PlansView range={{ from: "2026-12-01", to: "2026-12-31" }} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/2 loja\(s\) ativa\(s\) em plano pago\. F-contratada/)).toBeInTheDocument();
    expect(screen.queryByText(/Pela tabela seria/)).not.toBeInTheDocument();
  });

  it("(b) com preço combinado: o valor cobrado e quanto seria pela tabela", async () => {
    // Vip R$ 69,90 + Premium combinado R$ 199,00 (tabela R$ 299,00).
    getPlansFinance.mockResolvedValue({
      ...DATA,
      contracted: { amountInCents: 26890, catalogAmountInCents: 36890, stores: 2 },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PlansView range={{ from: "2026-12-01", to: "2026-12-31" }} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("R$ 268,90")).toBeInTheDocument();
    expect(
      screen.getByText(
        "2 loja(s) ativa(s) em plano pago. Com preços combinados. Pela tabela seria R$ 368,90. F-contratada",
      ),
    ).toBeInTheDocument();
  });
});

describe("PlansView: planos novos", () => {
  it("usa o nome e o preço que vêm da API; código desconhecido usa o nome", async () => {
    cleanup();
    getPlansFinance.mockResolvedValue({
      ...DATA,
      received: { ...DATA.received, byPlan: [{ planCode: "PREMIUM_15", kind: "RENEWAL", count: 1, amountInCents: 14990 }] },
      storesByPlan: [
        { planCode: "PREMIUM_15", planName: "Premium 15", monthlyPriceInCents: 0, display: { name: "Premium 15", priceLabel: "R$ 149,90 a cada 30 dias" }, stores: 1, active: 1, pastDue: 0, suspended: 0, cancelled: 0 },
        { planCode: "PREMIUM_50", planName: "Premium 50", monthlyPriceInCents: 34900, stores: 1, active: 1, pastDue: 0, suspended: 0, cancelled: 0 },
      ],
      upcoming: [{ ...DATA.upcoming[0], planCode: "PREMIUM_15", scheduledPlanCode: "PREMIUM_50" }],
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PlansView range={{ from: "2026-11-01", to: "2026-11-30" }} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("R$ 149,90 a cada 30 dias")).toBeInTheDocument();
    expect(screen.getByText("Premium 50")).toBeInTheDocument();
    expect(screen.getByText("R$ 349,00")).toBeInTheDocument();
    expect(screen.getByText(/Premium 15 · mensalidade \(1\)/)).toBeInTheDocument();
    expect(screen.getByText(/Premium 15 → Premium 50/)).toBeInTheDocument();
    expect(screen.queryByText(/PREMIUM_/)).not.toBeInTheDocument();
  });
});

describe("PlansView: Premium antigo e novos na mesma linha", () => {
  function renderView(data: unknown = DATA) {
    cleanup();
    getPlansFinance.mockResolvedValue(data);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PlansView range={{ from: "2026-11-01", to: "2026-11-30" }} />
      </QueryClientProvider>,
    );
  }

  it("com a tabela nova valendo, a linha Premium não mostra um preço só", async () => {
    getOffers.mockResolvedValue({ novaActive: true, offers: [] });
    renderView();
    expect(await screen.findByText("Vários preços (ver Assinaturas)")).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: /299,00/ })).not.toBeInTheDocument();
  });

  it("uma linha por Premium novo: a do Premium antigo volta a mostrar o preço dele", async () => {
    getOffers.mockResolvedValue({ novaActive: true, offers: [] });
    renderView({
      ...DATA,
      storesByPlan: [
        ...DATA.storesByPlan,
        { planCode: "PREMIUM_15", planName: "Premium 15", monthlyPriceInCents: 14990, display: { name: "Premium 15", priceLabel: "R$ 149,90 a cada 30 dias" }, stores: 1, active: 1, pastDue: 0, suspended: 0, cancelled: 0 },
      ],
    });
    expect(await screen.findByRole("cell", { name: /299,00/ })).toBeInTheDocument();
    expect(screen.queryByText(/Vários preços/)).not.toBeInTheDocument();
  });

  it("sem acesso a Assinaturas (403): o preço de hoje, sem aviso de erro", async () => {
    getOffers.mockRejectedValue(new Error("403"));
    renderView();
    expect(await screen.findByRole("cell", { name: /299,00/ })).toBeInTheDocument();
    expect(screen.queryByText(/Vários preços/)).not.toBeInTheDocument();
  });
});
