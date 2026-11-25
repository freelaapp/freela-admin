import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * F2.1, ruling de completude de 25/11: o "Recolocar como suplente" e o "Escolher titular e
 * suplentes" do Admin só levam `authorization` no reenvio depois do 422
 * SUPPORT_AUTHORIZATION_REQUIRED. Sem ela, o pedido é byte a byte o de hoje (o POST do recolocar
 * sai sem corpo; o do escolher, sem o campo), porque a rota da API roda com `forbidNonWhitelisted`.
 */
const { post } = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get: vi.fn(), post, put: vi.fn(), patch: vi.fn(), delete: vi.fn() }),
}));

import { adminReinstateReserve } from "./admin-api";
import { chooseVacancyTeam } from "./selection-round-api";

const AUTORIZACAO = {
  authorizedByUserId: "u1",
  authorizedByName: null,
  channel: "CALL" as const,
  authorizedAt: null,
  note: "Carla pediu por telefone",
};

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue({ data: { data: { ok: true } } });
});

describe("adminReinstateReserve (F2.1)", () => {
  it("sem autorização: o POST de sempre, sem corpo", async () => {
    await adminReinstateReserve("v1", "r1");
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]).toEqual(["/vacancies/v1/reserves/r1/reinstate"]);
  });

  it("com autorização (reenvio do 422): o corpo é só { authorization }", async () => {
    await adminReinstateReserve("v1", "r1", AUTORIZACAO);
    expect(post.mock.calls[0]).toEqual([
      "/vacancies/v1/reserves/r1/reinstate",
      { authorization: AUTORIZACAO },
    ]);
  });
});

describe("chooseVacancyTeam (F2.1)", () => {
  it("sem autorização: o corpo de sempre, sem o campo", async () => {
    await chooseVacancyTeam("v1", { principalCandidacyId: "c1", reserveCandidacyIds: ["c2"] });
    expect(post.mock.calls[0][0]).toBe("/vacancies/v1/choose");
    expect(post.mock.calls[0][1]).toStrictEqual({
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2"],
    });
  });

  it("com autorização (reenvio do 422): o mesmo corpo com `authorization`", async () => {
    await chooseVacancyTeam("v1", {
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2"],
      authorization: AUTORIZACAO,
    });
    expect(post.mock.calls[0][1]).toStrictEqual({
      principalCandidacyId: "c1",
      reserveCandidacyIds: ["c2"],
      authorization: AUTORIZACAO,
    });
  });
});
