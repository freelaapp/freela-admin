import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../infrastructure/admin-api", () => ({ findAdminVacancy: vi.fn(), adminFinalizeVacancy: vi.fn() }));

import { adminFinalizeVacancy, findAdminVacancy, type VacancyItem } from "../infrastructure/admin-api";
import { useFinalizeVacancy } from "./use-admin-cancel-vacancy";
import { useAdminVacancyById } from "./use-admin-vacancy-by-id";

const vaga = (id: string, status: string) => ({ id, status }) as VacancyItem;

function montar<T>(hook: () => T) {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(hook, { wrapper });
}

describe("useAdminVacancyById: a vaga que não está na lista carregada", () => {
  // Com chaves: devolver o mock faria o Vitest chamá-lo como limpeza depois do teste.
  beforeEach(() => {
    vi.mocked(findAdminVacancy).mockReset();
  });

  it("é relida depois de uma ação na vaga, como a lista", async () => {
    vi.mocked(adminFinalizeVacancy).mockResolvedValue({} as never);
    vi.mocked(findAdminVacancy).mockResolvedValue(vaga("v1", "OPEN"));
    const { result } = montar(() => ({ avulsa: useAdminVacancyById("v1"), finalizar: useFinalizeVacancy() }));
    await waitFor(() => expect(result.current.avulsa.data?.status).toBe("OPEN"));

    vi.mocked(findAdminVacancy).mockResolvedValue(vaga("v1", "CLOSED"));
    await act(async () => {
      await result.current.finalizar.mutateAsync({ vacancyId: "v1" });
    });
    await waitFor(() => expect(result.current.avulsa.data?.status).toBe("CLOSED"));
  });

  it("enquanto não chega, vale a última linha daquela vaga; a de outra vaga, não", async () => {
    vi.mocked(findAdminVacancy).mockReturnValue(new Promise(() => {}));
    const daMesma = montar(() => useAdminVacancyById("v1", vaga("v1", "OPEN")));
    expect(daMesma.result.current.data?.status).toBe("OPEN");
    expect(daMesma.result.current.isFetched).toBe(false);
    const deOutra = montar(() => useAdminVacancyById("v2", vaga("v1", "OPEN")));
    expect(deOutra.result.current.data).toBeUndefined();
  });
});
