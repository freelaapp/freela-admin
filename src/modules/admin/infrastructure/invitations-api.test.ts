import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post }),
}));

import { apiErrorOf } from "./api-error";
import { exportInvitations, getInvitations, isFeatureDisabled } from "./invitations-api";

function apiError(status: number, data: unknown) {
  return new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  });
}

/** O exemplo do §5.2 do plano da F4, literal. */
const example = {
  summary: {
    invitations: 14,
    accepted: 6,
    declined: 5,
    noResponse: 3,
    withdrawnAfterAccept: 1,
    period: { from: "2026-08-26", to: "2026-11-24" },
    firstRecordAt: "2026-11-26T12:00:00.000Z",
    text: "14 convites · 6 aceitos · 5 recusados · 3 sem resposta. Recusar não muda a nota.",
    source: "Fonte: registro de convites, 26/08 a 24/11.",
  },
  items: [
    {
      key: "PRESELECTION:7f0c:2026-11-22T17:05:00.000Z",
      type: "PRESELECTION",
      typeLabel: 'Pré-seleção ("Ainda pode ir?")',
      sentAt: "2026-11-22T17:05:00.000Z",
      deadlineAt: "2026-11-22T17:30:00.000Z",
      channel: "WHATSAPP",
      vacancy: { id: "vac-1", title: "Garçom", startTime: "2026-11-29T21:00:00.000Z" },
      contractor: { id: "ctr-1", name: "Bar do Zé" },
      provider: { providerGlobalId: "pg-1", name: "Maria Souza" },
      result: {
        outcome: "DECLINED",
        label: 'Recusou ("Não posso")',
        at: "2026-11-22T17:20:00.000Z",
        channel: "WHATSAPP",
        hoursBefore: null,
        points: 0,
      },
    },
  ],
  page: 1,
  pageSize: 50,
  total: 14,
};

describe("invitations-api (A1)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("Zod aceita o §5.2 e campo a mais", async () => {
    get.mockResolvedValue({
      data: { data: { ...example, extra: "?", summary: { ...example.summary, novo: 1 } } },
    });
    const out = await getInvitations(
      { kind: "provider", providerGlobalId: "pg-1" },
      { from: "2026-08-26", to: "2026-11-24" },
    );
    expect(out.disabled).toBe(false);
    if (out.disabled) return;
    expect(out.list.summary.text).toBe(example.summary.text);
    expect(out.list.summary.source).toBe(example.summary.source);
    expect(out.list.items).toHaveLength(1);
    expect(out.list.items[0].result?.label).toBe('Recusou ("Não posso")');
    expect(out.list.total).toBe(14);
  });

  it("rota do freelancer manda contractorId só quando há filtro; a da empresa manda providerGlobalId", async () => {
    get.mockResolvedValue({ data: { data: example } });
    await getInvitations(
      { kind: "provider", providerGlobalId: "pg-1" },
      { from: "2026-08-26", to: "2026-11-24", contractorId: "ctr-1", providerGlobalId: "ignorado" },
    );
    expect(get).toHaveBeenLastCalledWith("/providers/pg-1/invitations", {
      params: { from: "2026-08-26", to: "2026-11-24", contractorId: "ctr-1", page: 1, pageSize: 50 },
    });
    await getInvitations(
      { kind: "contractor", contractorId: "ctr-1" },
      { from: "2026-08-26", to: "2026-11-24", contractorId: "ignorado" },
    );
    expect(get).toHaveBeenLastCalledWith("/contractors/ctr-1/invitations", {
      params: { from: "2026-08-26", to: "2026-11-24", page: 1, pageSize: 50 },
    });
  });

  it("result nulo (antes do prazo) e campos opcionais ausentes não quebram", async () => {
    const { result: _r, deadlineAt: _d, ...rest } = example.items[0];
    get.mockResolvedValue({ data: { data: { ...example, items: [rest] } } });
    const out = await getInvitations(
      { kind: "provider", providerGlobalId: "pg-1" },
      { from: "2026-08-26", to: "2026-11-24" },
    );
    if (out.disabled) throw new Error("não devia");
    expect(out.list.items[0].result).toBeNull();
    expect(out.list.items[0].deadlineAt).toBeNull();
  });

  it("404 FEATURE_DISABLED vira disabled", async () => {
    get.mockRejectedValue(apiError(404, { error: { code: "FEATURE_DISABLED", message: "x" } }));
    const out = await getInvitations(
      { kind: "provider", providerGlobalId: "pg-1" },
      { from: "2026-08-26", to: "2026-11-24" },
    );
    expect(out).toEqual({ disabled: true });
  });

  it("outro 404 continua erro", async () => {
    const err = apiError(404, { error: { code: "PROVIDER_NOT_FOUND", message: "x" } });
    expect(isFeatureDisabled(err)).toBe(false);
    get.mockRejectedValue(err);
    await expect(
      getInvitations({ kind: "provider", providerGlobalId: "pg-1" }, { from: "a", to: "b" }),
    ).rejects.toBe(err);
  });

  it("a exportação é POST com o motivo no corpo e baixa por blob, sem token na URL", async () => {
    const blob = new Blob(["﻿a;b"], { type: "text/csv" });
    post.mockResolvedValue({
      data: blob,
      headers: {
        "content-disposition": 'attachment; filename="convites-freelancer-2026-08-26-a-2026-11-24.csv"',
      },
    });
    const file = await exportInvitations(
      { kind: "provider", providerGlobalId: "pg-1" },
      {
        from: "2026-08-26",
        to: "2026-11-24",
        reason: "  Pedido do advogado no processo 0001234 ",
      },
    );
    expect(post).toHaveBeenCalledWith(
      "/providers/pg-1/invitations/export",
      {
        from: "2026-08-26",
        to: "2026-11-24",
        reason: "Pedido do advogado no processo 0001234",
        legalHoldId: null,
      },
      { responseType: "blob" },
    );
    const [url] = post.mock.calls[0];
    expect(String(url)).not.toMatch(/token|reason|motivo/i);
    expect(file.blob).toBe(blob);
    expect(file.filename).toBe("convites-freelancer-2026-08-26-a-2026-11-24.csv");
  });

  it("a exportação da empresa leva providerGlobalId (e nunca contractorId)", async () => {
    post.mockResolvedValue({ data: new Blob(["x"]), headers: {} });
    const file = await exportInvitations(
      { kind: "contractor", contractorId: "ctr-1" },
      { from: "2026-08-26", to: "2026-11-24", providerGlobalId: "pg-1", legalHoldId: "hold-1" },
    );
    expect(post).toHaveBeenCalledWith(
      "/contractors/ctr-1/invitations/export",
      { from: "2026-08-26", to: "2026-11-24", providerGlobalId: "pg-1", reason: null, legalHoldId: "hold-1" },
      { responseType: "blob" },
    );
    expect(file.filename).toBe("convites-empresa-2026-08-26-a-2026-11-24.csv");
  });

  it("o 422 que chega como Blob volta com o código lido do JSON", async () => {
    const body = {
      error: {
        code: "RECORDS_EXPORT_TOO_LARGE",
        message: "x",
        details: { vacancies: 612, max: 500 },
      },
    };
    post.mockRejectedValue(
      apiError(422, new Blob([JSON.stringify(body)], { type: "application/json" })),
    );
    const err = await exportInvitations(
      { kind: "provider", providerGlobalId: "pg-1" },
      { from: "2026-08-26", to: "2026-11-24", reason: "Pedido do advogado" },
    ).catch((e: unknown) => e);
    const parsed = apiErrorOf(err);
    expect(parsed.code).toBe("RECORDS_EXPORT_TOO_LARGE");
    expect(parsed.extra.details).toEqual({ vacancies: 612, max: 500 });
  });
});
