import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ providers: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast: { warning: h.warning, success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/admin-api", () => ({ getAdminProviders: h.providers }));

import { useExportProviders } from "./use-export-providers";

/** Páginas de 500 linhas com códigos que não se repetem. */
const serve = (total: number) =>
  h.providers.mockImplementation(async ({ page, limit }: { page: number; limit: number }) => ({
    total,
    data: Array.from({ length: Math.max(0, Math.min(limit, total - (page - 1) * limit)) }, (_, i) => ({
      id: `p${(page - 1) * limit + i}`,
      name: "Ana",
      trabalhos: 0,
    })),
  }));

const download = async (filters: Record<string, string>) => {
  const { result } = renderHook(() => useExportProviders());
  return result.current.download(filters, new AbortController().signal);
};

describe("planilha de freelancers", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("manda os filtros da tela, inclusive a prioridade, sem filtrar de novo no navegador", async () => {
    serve(2);
    const file = await download({ priority: "low" });
    expect(h.providers).toHaveBeenCalledWith(
      expect.objectContaining({ priority: "low", page: 1, limit: 500 }),
      expect.any(AbortSignal),
    );
    expect(file.filename).toMatch(/^freelancers-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(file.blob.size).toBeGreaterThan(0);
    expect(h.warning).not.toHaveBeenCalled();
  });

  it("cortada em 100 mil: diz quantas saíram de quantas", async () => {
    serve(232_394);
    await download({});
    expect(h.providers).toHaveBeenCalledTimes(200);
    expect(h.warning).toHaveBeenCalledWith(
      "A planilha saiu cortada: 100.000 de 232.394 freelancers. Filtre e baixe em partes.",
      expect.anything(),
    );
  }, 30_000);
});
