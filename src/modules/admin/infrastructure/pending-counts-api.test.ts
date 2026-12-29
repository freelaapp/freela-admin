import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get }),
}));

import { getPendingCounts } from "./pending-counts-api";

describe("getPendingCounts", () => {
  beforeEach(() => get.mockReset());

  it("grupo ausente ou fora do formato vira null, nunca zero", async () => {
    get.mockResolvedValue({
      data: {
        data: {
          supportQueue: { count: 2, label: "2 casos." },
          attendance: { count: "x", label: "?" },
          finance: { count: 3, label: "sem a conta aberta" },
        },
      },
    });

    const counts = await getPendingCounts();

    expect(get).toHaveBeenCalledWith("/cases/pending-counts");
    expect(counts.supportQueue).toEqual({ count: 2, label: "2 casos." });
    expect(counts.attendance).toBeNull();
    expect(counts.occurrences).toBeNull();
    expect(counts.finance).toBeNull();
  });

  it("resposta sem data é erro", async () => {
    get.mockResolvedValue({ data: {} });
    await expect(getPendingCounts()).rejects.toThrow();
  });
});
