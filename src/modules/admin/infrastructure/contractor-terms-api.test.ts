import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => ({ get }) }));

import { getContractorTermsSummary } from "./contractor-terms-api";

function apiError(status: number, code: string) {
  return new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "x" } },
  });
}

describe("contractor-terms-api (A8)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lê o resumo (§5.4) e tolera campo a mais", async () => {
    get.mockResolvedValue({
      data: {
        data: {
          version: { code: "2026-12-01", publishedAt: "2026-12-01T03:00:00.000Z", legalReviewPending: false },
          activeStores: 240,
          accepted: 132,
          notAccepted: 108,
          source: "aceites gravados",
          calc: "Lojas ativas = …",
          at: "2026-11-24T17:05:00.000Z",
          extra: 1,
        },
      },
    });
    const out = await getContractorTermsSummary();
    expect(get).toHaveBeenCalledWith("/contractor-terms/summary");
    expect(out).toMatchObject({ activeStores: 240, accepted: 132, version: { code: "2026-12-01" } });
  });

  it("404 FEATURE_DISABLED e 503 TERMS_STATUS_UNAVAILABLE: null (não mostra)", async () => {
    get.mockRejectedValueOnce(apiError(404, "FEATURE_DISABLED"));
    expect(await getContractorTermsSummary()).toBeNull();
    get.mockRejectedValueOnce(apiError(503, "TERMS_STATUS_UNAVAILABLE"));
    expect(await getContractorTermsSummary()).toBeNull();
  });

  it("sem versão publicada: null", async () => {
    get.mockResolvedValue({
      data: { data: { version: null, activeStores: 240, accepted: 0, notAccepted: 240, source: "aceites gravados", at: "2026-11-24T17:05:00.000Z" } },
    });
    expect(await getContractorTermsSummary()).toBeNull();
  });
});
