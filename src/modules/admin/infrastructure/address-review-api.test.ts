import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post, patch }),
}));

import {
  getAddressReviewEnabled,
  getLocationIssues,
  pinContractorLocation,
  type ContractorLocationView,
} from "./address-review-api";
import { updateAdminContractor } from "./admin-api";

function axiosError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data,
  });
}

const exact: ContractorLocationView = {
  latitude: -23.5,
  longitude: -46.6,
  precision: "ADDRESS",
  level: "ADDRESS_CHECKED",
  label: "Endereço exato (conferido)",
  exact: true,
  checked: true,
  basis: "CEP",
};

describe("address-review-api", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    patch.mockReset();
  });

  it("status: ligado só com `enabled: true`; 404 (API anterior) = desligado, sem erro", async () => {
    get.mockResolvedValueOnce({ data: { data: { enabled: true } } });
    await expect(getAddressReviewEnabled()).resolves.toBe(true);
    expect(get).toHaveBeenCalledWith("/location-issues/status", { signal: undefined });

    get.mockResolvedValueOnce({ data: { data: { enabled: false } } });
    await expect(getAddressReviewEnabled()).resolves.toBe(false);

    get.mockRejectedValueOnce(axiosError(404, { error: { code: "NOT_FOUND" } }));
    await expect(getAddressReviewEnabled()).resolves.toBe(false);

    get.mockRejectedValueOnce(axiosError(500, {}));
    await expect(getAddressReviewEnabled()).rejects.toBeInstanceOf(AxiosError);
  });

  it("lista: página e tamanho na consulta; desembrulha `data`", async () => {
    get.mockResolvedValueOnce({ data: { data: { generatedAt: "x" } } });
    await expect(getLocationIssues({ page: 2, pageSize: 30 })).resolves.toEqual({ generatedAt: "x" });
    expect(get).toHaveBeenCalledWith("/location-issues", { signal: undefined, params: { page: 2, pageSize: 30 } });
  });

  it("fixar: POST com o corpo exato, id escapado", async () => {
    post.mockResolvedValueOnce({ data: { data: { contractorId: "c/1" } } });
    await pinContractorLocation("c/1", { latitude: -23.1, longitude: -46.2, reason: "Liguei para a empresa" });
    expect(post).toHaveBeenCalledWith("/contractors/c%2F1/location", {
      latitude: -23.1,
      longitude: -46.2,
      reason: "Liguei para a empresa",
    });
  });
});

describe("updateAdminContractor (o PATCH do Editar Empresa)", () => {
  beforeEach(() => patch.mockReset());

  it("chave desligada (só `data`): `location` nulo, a empresa em `data`", async () => {
    patch.mockResolvedValueOnce({ data: { data: { id: "c1", companyName: "Bar" } } });
    await expect(updateAdminContractor("c1", { cep: "13000-000" })).resolves.toEqual({
      data: { id: "c1", companyName: "Bar" },
      location: null,
    });
    expect(patch).toHaveBeenCalledWith("/contractors/c1", { cep: "13000-000" });
  });

  it("chave ligada: `location` ao lado de `data` chega à tela", async () => {
    const location = { before: exact, after: exact, changed: false, upcomingVacancies: null };
    patch.mockResolvedValueOnce({ data: { data: { id: "c1" }, location } });
    await expect(updateAdminContractor("c1", {})).resolves.toEqual({ data: { id: "c1" }, location });
  });

  it("`location` sem o formato esperado é ignorado (tela de hoje)", async () => {
    patch.mockResolvedValueOnce({ data: { data: { id: "c1" }, location: { foo: 1 } } });
    await expect(updateAdminContractor("c1", {})).resolves.toEqual({ data: { id: "c1" }, location: null });
  });
});
