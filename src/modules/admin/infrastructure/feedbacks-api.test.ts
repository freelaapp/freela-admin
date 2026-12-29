import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }),
}));

import { getFeedbackCounters, getFeedbackDetail, getFeedbacksPage } from "./admin-lists-api";

const side = { name: null, avatarUrl: null, companyName: null, jobTitle: null, city: null, uf: null };
const row = {
  id: "f/1",
  jobId: "j",
  createdAt: "2026-12-01T00:00:00.000Z",
  role: "PROVIDER",
  rating: 5,
  comment: null,
  authorId: "u",
  vacancyTitle: null,
  author: side,
  target: null,
  scores: { punctuality: null, instructions: null, courtesy: null, rehire: null, system: null },
};

beforeEach(() => get.mockReset());

describe("rotas das avaliações em páginas", () => {
  it("lista: caminho, parâmetros e linha sem contato", async () => {
    get.mockResolvedValue({
      data: {
        data: [{ ...row, author: { ...side, email: "x@y.com" } }],
        page: { limit: 50, nextCursor: null },
        total: { value: 1, approx: false },
      },
    });
    const page = await getFeedbacksPage({ limit: 50, rating: "5" });
    expect(get.mock.calls[0][0]).toBe("/bars-restaurants/admin/lists/feedbacks");
    expect(get.mock.calls[0][1].params).toEqual({ limit: 50, rating: "5" });
    expect(page.data[0].author).not.toHaveProperty("email");
  });

  it("contadores e detalhe vêm dentro de data; o código vai escapado", async () => {
    const received = { count: 0, sum: 0, average: null };
    const counters = { total: 0, byRating: [], received: { freelancers: received, contractors: received } };
    get.mockResolvedValueOnce({ data: { data: counters } });
    await expect(getFeedbackCounters({ role: "PROVIDER" })).resolves.toEqual(counters);
    expect(get.mock.calls[0][0]).toBe("/bars-restaurants/admin/lists/feedbacks/counters");

    const full = { ...side, email: "x@y.com", phone: null };
    get.mockResolvedValueOnce({ data: { data: { ...row, author: full, target: null } } });
    await expect(getFeedbackDetail("f/1")).resolves.toMatchObject({ author: { email: "x@y.com" } });
    expect(get.mock.calls[1][0]).toBe("/bars-restaurants/admin/feedbacks/f%2F1");
  });
});
