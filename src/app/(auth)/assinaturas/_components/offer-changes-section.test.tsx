import "@testing-library/jest-dom";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OfferChangesSection } from "./offer-changes-section";

const api = vi.hoisted(() => ({ getOfferChanges: vi.fn() }));

vi.mock("@/modules/admin/infrastructure/offers-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <OfferChangesSection storeId="store-1" />
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("Trocas de plano da loja", () => {
  it("mostra de onde para onde, a origem, quem e o motivo", async () => {
    api.getOfferChanges.mockResolvedValue([
      {
        createdAt: "2027-01-05T15:00:00.000Z",
        source: "ADMIN",
        fromName: "Grátis",
        toName: "Premium 15",
        reason: "Combinado com o comercial",
        actorEmail: "denner@freela.com",
      },
      { createdAt: "2027-01-06T15:00:00.000Z", source: "NOVA_ORIGEM", toName: "Grátis" },
    ]);
    renderSection();

    expect(await screen.findByText("Grátis → Premium 15")).toBeInTheDocument();
    expect(screen.getByText("Pelo painel")).toBeInTheDocument();
    expect(screen.getByText(/Combinado com o comercial/)).toBeInTheDocument();
    expect(screen.getByText(/denner@freela\.com/)).toBeInTheDocument();
    expect(screen.getByText("NOVA_ORIGEM")).toBeInTheDocument();
    expect(api.getOfferChanges).toHaveBeenCalledWith("store-1");
  });

  it("data e hora de Brasília, sem segundos", async () => {
    api.getOfferChanges.mockResolvedValue([
      { createdAt: "2027-01-06T01:00:00.000Z", source: "ADMIN", toName: "Grátis" },
    ]);
    renderSection();
    expect(await screen.findByText(/^05\/01\/2027,? 22:00$/)).toBeInTheDocument();
  });

  it("vazio", async () => {
    api.getOfferChanges.mockResolvedValue([]);
    renderSection();
    expect(await screen.findByText("Nenhuma troca de plano registrada.")).toBeInTheDocument();
  });

  it("erro", async () => {
    api.getOfferChanges.mockRejectedValue(new Error("500"));
    renderSection();
    expect(await screen.findByText("Não conseguimos carregar as trocas de plano.")).toBeInTheDocument();
  });

  it("API sem a rota: nada aparece", async () => {
    api.getOfferChanges.mockResolvedValue(null);
    renderSection();
    await waitFor(() => expect(screen.queryByText("Trocas de plano")).not.toBeInTheDocument());
  });
});
