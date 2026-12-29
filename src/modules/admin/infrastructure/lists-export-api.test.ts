import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }),
}));

import { exportContractors, exportFreelancers } from "./admin-lists-api";

const csv = new Blob(["nome\r\n"]);
const signal = new AbortController().signal;

beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({ data: csv, headers: {} });
});

describe("planilhas pela API", () => {
  it("freelancers: rota nova, só os filtros da tela, sem limit nem cursor, sem limite de tempo", async () => {
    const extra = { uf: "SP", q: "maria", sort: "-createdAt", city: undefined, limit: 50, cursor: "x", search: "y" };
    const file = await exportFreelancers(extra, signal);
    expect(get).toHaveBeenCalledWith("/bars-restaurants/admin/lists/freelancers/export.csv", {
      params: { uf: "SP", q: "maria", sort: "-createdAt" },
      signal,
      timeout: 0,
      responseType: "blob",
    });
    expect(file.blob).toBe(csv);
    // O CORS não expõe o Content-Disposition: o nome é dado aqui.
    expect(file.filename).toMatch(/^freelancers-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("empresas: uf, termos, busca e ordem; usa o nome da API quando ele chega", async () => {
    get.mockResolvedValue({
      data: csv,
      headers: { "content-disposition": 'attachment; filename="empresas-2026-12-29.csv"' },
    });
    const file = await exportContractors({ uf: "SP", termsPending: "true", q: "", sort: "name" }, signal);
    expect(get.mock.calls[0][0]).toBe("/bars-restaurants/admin/lists/contractors/export.csv");
    expect(get.mock.calls[0][1].params).toEqual({ uf: "SP", termsPending: "true", sort: "name" });
    expect(file.filename).toBe("empresas-2026-12-29.csv");
  });

  it("o erro sobe como veio: o botão lê o corpo do 409", async () => {
    const failure = { isAxiosError: true, response: { status: 409, data: new Blob(["{}"]) } };
    get.mockRejectedValue(failure);
    await expect(exportContractors({}, signal)).rejects.toBe(failure);
  });
});
