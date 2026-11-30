import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * K9 (aderência): o "Colocar na vaga" só leva `authorization` no reenvio depois do 422
 * SUPPORT_AUTHORIZATION_REQUIRED. Sem ela, o POST é o de hoje, sem corpo (a rota da API roda com
 * `forbidNonWhitelisted`).
 */
const { post } = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get: vi.fn(), post, put: vi.fn(), patch: vi.fn(), delete: vi.fn() }),
}));

import { adminAcceptCandidacy } from "./admin-api";

const AUTORIZACAO = {
  authorizedByUserId: "u1",
  authorizedByName: null,
  channel: "CALL" as const,
  authorizedAt: null,
  note: "Carla pediu por telefone",
};

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue({ data: { data: { candidacyId: "c1" } } });
});

describe("adminAcceptCandidacy (K9)", () => {
  it("sem autorização: o POST de sempre, sem corpo", async () => {
    await adminAcceptCandidacy("c1");
    expect(post.mock.calls[0]).toEqual(["/candidacies/c1/accept"]);
  });

  it("com autorização (reenvio do 422): o corpo é só { authorization }", async () => {
    await adminAcceptCandidacy("c1", AUTORIZACAO);
    expect(post.mock.calls[0]).toEqual(["/candidacies/c1/accept", { authorization: AUTORIZACAO }]);
  });
});
