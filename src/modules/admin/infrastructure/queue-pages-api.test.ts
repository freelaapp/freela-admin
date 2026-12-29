import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }),
}));

import { getAdminPrestartChecks } from "./admin-api";
import { listInactiveAccounts } from "./inactive-accounts-api";

beforeEach(() => get.mockReset());

describe("filas em páginas: paged na primeira, cursor nas seguintes", () => {
  it("contas paradas", async () => {
    get.mockResolvedValue({
      data: {
        data: { mode: "REPORT", items: [] },
        page: { limit: 50, nextCursor: "c2" },
        total: { value: 9, approx: false },
      },
    });
    await expect(listInactiveAccounts("open")).resolves.toMatchObject({
      mode: "REPORT",
      page: { nextCursor: "c2" },
      total: { value: 9 },
    });
    expect(get.mock.calls[0][1].params).toEqual({ status: "open", paged: true });
    await listInactiveAccounts("open", "c2");
    expect(get.mock.calls[1][1].params).toEqual({ status: "open", cursor: "c2" });
  });

  it("confirmação do dia, e a API antiga sem page", async () => {
    get.mockResolvedValue({ data: { data: [] } });
    await expect(getAdminPrestartChecks({ day: "2026-12-29", filter: "all" })).resolves.toEqual({ items: [] });
    expect(get.mock.calls[0][1].params).toEqual({ day: "2026-12-29", filter: "all", paged: true });
    await getAdminPrestartChecks({ day: "2026-12-29", filter: "all", cursor: "c2" });
    expect(get.mock.calls[1][1].params).toEqual({ day: "2026-12-29", filter: "all", cursor: "c2" });
  });
});
