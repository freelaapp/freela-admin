import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../infrastructure/admin-api", () => ({ adminRemoveCandidacy: vi.fn() }));

import { adminRemoveCandidacy } from "../infrastructure/admin-api";
import { useAdminRemoveCandidacy } from "./use-admin-remove-candidacy";

/** Desvincula (dando certo ou não) e devolve as chaves relidas. */
async function desvincular(input: { vacancyId: string; candidacyId: string; reason?: string }) {
  const client = new QueryClient();
  const spy = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useAdminRemoveCandidacy(), { wrapper });
  await act(async () => {
    await result.current.mutateAsync(input).catch(() => undefined);
  });
  return spy.mock.calls.map((c) => c[0]?.queryKey);
}

const RELIDAS = [
  ["admin", "vacancies"],
  ["admin", "vacancy-candidacies"],
  ["admin", "vacancy-reserves", "vac-1"],
  // Revisão de 02/12: sem reler o detalhe, o cartão seguia com a pessoa removida como Titular.
  ["admin", "vacancy-operations", "vac-1"],
];

describe("useAdminRemoveCandidacy: o que relê depois do desvínculo", () => {
  // Com chaves: devolver o mock faria o Vitest chamá-lo como limpeza depois do teste.
  beforeEach(() => {
    vi.mocked(adminRemoveCandidacy).mockReset();
  });

  it("deu certo: relê a lista, os candidatos, os suplentes e o detalhe /operations da vaga", async () => {
    vi.mocked(adminRemoveCandidacy).mockResolvedValue({ vacancyReopened: true } as never);
    const keys = await desvincular({ vacancyId: "vac-1", candidacyId: "cand-ana" });
    expect(adminRemoveCandidacy).toHaveBeenCalledWith("vac-1", "cand-ana", undefined);
    for (const key of RELIDAS) expect(keys).toContainEqual(key);
  });

  it("a API recusou (422): relê as mesmas quatro (a tela mostrava um estado que o servidor não tem)", async () => {
    vi.mocked(adminRemoveCandidacy).mockRejectedValue(new Error("422"));
    const keys = await desvincular({ vacancyId: "vac-1", candidacyId: "cand-ana", reason: "faltou" });
    expect(adminRemoveCandidacy).toHaveBeenCalledWith("vac-1", "cand-ana", "faltou");
    for (const key of RELIDAS) expect(keys).toContainEqual(key);
  });
});
