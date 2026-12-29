import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ exported: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => ({ exportFreelancers: h.exported }));

import { formatCargo, useExportProviders } from "./use-export-providers";

describe("planilha de freelancers", () => {
  afterEach(cleanup);

  it("vem da API, com os filtros da tela e o sinal de cancelar", async () => {
    const file = { blob: new Blob(["ok"]), filename: "freelancers-2026-12-29.csv" };
    h.exported.mockResolvedValue(file);
    const { result } = renderHook(() => useExportProviders());
    const signal = new AbortController().signal;
    await expect(result.current.download({ uf: "SP", q: "(32) 9999" }, signal)).resolves.toBe(file);
    expect(h.exported).toHaveBeenCalledWith({ uf: "SP", q: "(32) 9999" }, signal);
  });

  it("o nome do cargo continua o mesmo para as outras telas", () => {
    expect(formatCargo("garcom_bartender")).toBe("Garcom Bartender");
  });
});
