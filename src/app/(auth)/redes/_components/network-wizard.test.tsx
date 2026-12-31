import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const searchOwnerCandidates = vi.hoisted(() => vi.fn());
vi.mock("@/modules/admin/infrastructure/networks-api", async (original) => ({
  ...(await original<object>()),
  searchOwnerCandidates,
}));

import { NetworkWizard } from "./network-wizard";

const candidate = {
  storeId: "s1",
  contractorUserId: "u1",
  name: "Loja Um",
  displayName: "Loja Um",
  cnpj: "11222333000181",
  city: "Santos",
  uf: "SP",
  contact: { email: null, phone: null },
  plan: { code: "PREMIUM_15", status: "ACTIVE", hasMultiStore: true, display: { name: "Premium 15" } },
  eligibility: "ELIGIBLE",
  ownedOrganizationId: null,
  organization: { id: "o1", name: "Loja Um", isNetwork: false, storeCount: 1 },
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("NetworkWizard: planos novos", () => {
  it("o candidato a matriz mostra o nome do plano que veio da API", async () => {
    searchOwnerCandidates.mockResolvedValue([candidate]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <NetworkWizard onOpenNetwork={vi.fn()} />
      </QueryClientProvider>,
    );
    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText(/Nome, e-mail ou CNPJ da matriz/), {
        target: { value: "loja" },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    });

    expect(await screen.findByText("Premium 15", undefined, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByText("PREMIUM_15")).toBeNull();
  });
});
