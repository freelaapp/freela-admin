import { describe, expect, it } from "vitest";
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { AxiosError } from "axios";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { apiErrorOf } from "./api-error";

/**
 * Códigos de erro da F2 (risco trabalhista) tratados pelas telas do admin. O cliente HTTP
 * (`createAuthedClient`) só mexe em 401 de leitura; qualquer outro código chega à tela como a API
 * mandou, com `details` e `fields`. Este spec prova isso com o cliente real e um adaptador falso.
 */
const F2_ERRORS: Array<{
  status: number;
  code: string;
  extra: Record<string, unknown>;
}> = [
  {
    status: 422,
    code: "RESERVE_APPROVAL_NEEDED",
    extra: {
      details: {
        requestId: "q1",
        reserveId: "r1",
        candidacyId: "c1",
        firstName: "Bia",
        vacancyId: "v2",
        version: 1,
      },
    },
  },
  {
    status: 409,
    code: "APPROVAL_CHANGED_MEANWHILE",
    extra: { details: { status: "APPROVED", decidedByKind: "CONTRACTOR", decidedByName: "Carla" } },
  },
  { status: 410, code: "APPROVAL_NO_LONGER_VALID", extra: { details: { reason: "SUGGESTION_GONE", nextRequestId: "q2" } } },
  { status: 404, code: "APPROVAL_REQUEST_NOT_FOUND", extra: {} },
  { status: 404, code: "FEATURE_DISABLED", extra: {} },
  { status: 422, code: "APPROVAL_TOO_LATE", extra: {} },
  { status: 422, code: "APPROVAL_OPTION_INVALID", extra: { fields: { candidacyId: "Escolha uma das opções da lista." } } },
  { status: 422, code: "APPROVAL_AUTHORIZER_REQUIRED", extra: { fields: { authorizedBy: "Escolha quem autorizou." } } },
  { status: 422, code: "APPROVAL_AUTHORIZER_INVALID", extra: { fields: { authorizedByUserId: "Escolha alguém da lista." } } },
  { status: 422, code: "APPROVAL_NOTE_REQUIRED", extra: { fields: { note: "Escreva de 5 a 500 letras." } } },
  { status: 422, code: "APPROVAL_CONTACT_TIME_INVALID", extra: { fields: { authorizedAt: "Use um horário válido." } } },
];

function failingClient(status: number, body: unknown) {
  const client = createAuthedClient("/v1/bars-restaurants/admin");
  const adapter: AxiosAdapter = (config: InternalAxiosRequestConfig) => {
    const response = { status, data: body, statusText: "", headers: {}, config } as AxiosResponse;
    return Promise.reject(new AxiosError("falhou", String(status), config, null, response));
  };
  client.defaults.adapter = adapter;
  return client;
}

describe("códigos de erro da F2 passam intactos pelo cliente do admin", () => {
  for (const { status, code, extra } of F2_ERRORS) {
    it(`${status} ${code}`, async () => {
      const client = failingClient(status, { error: { code, message: "Texto da API.", ...extra } });
      const err = await client.post("/vacancies/v1/reserve-approvals/q1/approve", {}).catch((e) => e);
      const parsed = apiErrorOf(err);
      expect(parsed.status).toBe(status);
      expect(parsed.code).toBe(code);
      expect(parsed.message).toBe("Texto da API.");
      expect(parsed.extra).toEqual(extra);
    });
  }

  it("GET também: o cliente não troca o código (só o 401 redireciona)", async () => {
    const client = failingClient(404, { error: { code: "FEATURE_DISABLED", message: "Desligado." } });
    const err = await client.get("/vacancies/v1/reserve-approvals").catch((e) => e);
    expect(apiErrorOf(err)).toMatchObject({ status: 404, code: "FEATURE_DISABLED" });
  });
});
