import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }),
}));

import { getAdminSearch } from "./admin-lists-api";

const empty = { contractors: [], freelancers: [], vacancies: [], users: [] };

beforeEach(() => get.mockReset());

describe("busca do topo: a borda", () => {
  it("manda o termo para a rota e devolve grupos e escondidos", async () => {
    const answer = {
      data: { ...empty, freelancers: [{ id: "p1", title: "Ana Modelo", subtitle: null }] },
      hidden: ["users"],
    };
    get.mockResolvedValue({ data: answer });
    const signal = new AbortController().signal;

    await expect(getAdminSearch("ana", signal)).resolves.toEqual(answer);
    expect(get).toHaveBeenCalledWith("/bars-restaurants/admin/search", { params: { q: "ana" }, signal });
  });

  it("resposta fora do formato é erro, não lista vazia", async () => {
    get.mockResolvedValue({ data: { data: empty } });

    await expect(getAdminSearch("ana")).rejects.toThrow();
  });
});
