import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getProviderReputation: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/reputation-api", () => api);

import { ProviderReputationNote } from "../_components/reputation-note";

function renderIt() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ProviderReputationNote providerGlobalId="pg-1" />
    </QueryClientProvider>,
  );
}

describe("frase da nota no detalhe do freelancer (A2)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("com faultOnly: 'Nota sem os descontos que não são falta (−4, −3, −2 e −10)', sem data", async () => {
    api.getProviderReputation.mockResolvedValue({ reputationScore: 92, faultOnly: true, minNoticeHours: 3 });
    renderIt();
    expect(
      await screen.findByText("Nota sem os descontos que não são falta (−4, −3, −2 e −10)"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/desde/)).not.toBeInTheDocument();
  });

  it("sem faultOnly (chave desligada): nada", async () => {
    api.getProviderReputation.mockResolvedValue({ reputationScore: 92, faultOnly: false, minNoticeHours: null });
    renderIt();
    await waitFor(() => expect(api.getProviderReputation).toHaveBeenCalledWith("pg-1"));
    expect(screen.queryByText(/Nota sem os descontos/)).not.toBeInTheDocument();
  });

  it("erro: nada", async () => {
    api.getProviderReputation.mockRejectedValue(new Error("rede"));
    renderIt();
    await waitFor(() => expect(api.getProviderReputation).toHaveBeenCalled());
    expect(screen.queryByText(/Nota sem os descontos/)).not.toBeInTheDocument();
  });
});
