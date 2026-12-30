import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ options: vi.fn() }));
vi.mock("../infrastructure/admin-lists-api", () => ({ getContractorOptions: h.options }));

import { useContractorNames } from "./use-contractor-options";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useContractorNames", () => {
  afterEach(cleanup);

  it("mais de 50 códigos: pede sem repetir, em partes de até 50 (o teto da API)", async () => {
    h.options.mockImplementation(async (_product: string, { ids }: { ids: string[] }) => ({
      data: ids.map((id) => ({ id: `c-${id}`, userId: id, name: `Bar ${id}`, contactName: null, city: null, uf: null })),
      hasMore: false,
    }));
    const ids = Array.from({ length: 120 }, (_, i) => `u${String(i).padStart(3, "0")}`);
    const { result } = renderHook(() => useContractorNames([...ids, "u000"]), { wrapper });
    await waitFor(() => expect(result.current.nameOf("u119")).toBe("Bar u119"));
    expect(h.options.mock.calls.map((c) => c[1].ids.length)).toEqual([50, 50, 20]);
  });

  it.each([
    ["sem acesso (403)", 403, "Seu acesso não mostra o nome da empresa"],
    ["falha de verdade (500)", 500, "Não conseguimos buscar o nome da empresa"],
  ])("%s: a frase diz o motivo certo", async (_caso, status, frase) => {
    h.options.mockRejectedValue(
      new AxiosError("x", undefined, undefined, undefined, { status, data: {} } as AxiosResponse),
    );
    const { result } = renderHook(() => useContractorNames(["u1"], "both"), { wrapper });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.labelOf("u1")).toBe(frase);
  });
});
