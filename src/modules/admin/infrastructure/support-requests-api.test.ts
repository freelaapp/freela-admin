import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
// O prefixo de cada cliente entra na chamada, para o teste conferir a rota inteira.
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: (prefix: string) => ({
    get: (path: string, config?: unknown) => get(`${prefix}${path}`, config),
    post: (path: string, body?: unknown) => post(`${prefix}${path}`, body),
  }),
}));

import {
  closeSupportRequest,
  getSupportRequest,
  getUserRecentVacancies,
  listSupportRequests,
  replySupportRequest,
} from "./support-requests-api";
import {
  recentVacancy,
  supportRequestDetail,
  supportRequestItem,
} from "../application/support-requests.test-fixtures";

const ok = (data: unknown) => ({ data: { data } });

/** O mesmo objeto sem alguns campos, como uma API que não os manda. */
function without(source: object, ...keys: string[]): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...source };
  for (const key of keys) delete copy[key];
  return copy;
}

describe("support-requests-api", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lista: pede a aba na rota do Admin e devolve os pedidos e os contadores", async () => {
    get.mockResolvedValue(
      ok({ items: [supportRequestItem()], counts: { open: 1, answered: 2, closed: 3 } }),
    );
    const out = await listSupportRequests("answered");
    expect(get).toHaveBeenCalledWith("/v1/admins/support-requests", {
      params: { status: "answered" },
      signal: undefined,
    });
    expect(out.counts).toEqual({ open: 1, answered: 2, closed: 3 });
    expect(out.items[0].requesterName).toBe("Ana Souza");
  });

  it("campos opcionais ausentes viram null; papel novo da API passa como texto", async () => {
    const raw = without(
      { ...supportRequestItem(), requesterRole: "CONTRACTOR", lastMessageSenderKind: "ROBO" },
      "requesterName",
      "waitingSince",
      "lastMessagePreview",
      "assignedAdminName",
    );
    get.mockResolvedValue(ok({ items: [raw], counts: { open: 1, answered: 0, closed: 0 } }));
    const [item] = (await listSupportRequests("open")).items;
    expect(item.requesterName).toBeNull();
    expect(item.waitingSince).toBeNull();
    expect(item.lastMessagePreview).toBeNull();
    expect(item.assignedAdminName).toBeNull();
    expect(item.lastMessageSenderKind).toBeNull();
    expect(item.requesterRole).toBe("CONTRACTOR");
  });

  it("resposta fora do formato lança (estado desconhecido, lista que não é lista)", async () => {
    get.mockResolvedValue(
      ok({ items: [{ ...supportRequestItem(), status: "PAUSED" }], counts: { open: 1, answered: 0, closed: 0 } }),
    );
    await expect(listSupportRequests("open")).rejects.toThrow();
    get.mockResolvedValue(ok({ items: "x" }));
    await expect(listSupportRequests("open")).rejects.toThrow();
    get.mockResolvedValue({ data: {} });
    await expect(listSupportRequests("open")).rejects.toThrow();
  });

  it("API antiga (sem closedBy e sem autoCloseAt): lista e detalhe continuam valendo, com os dois nulos", async () => {
    const raw = without(
      supportRequestItem({
        status: "CLOSED",
        closedAt: "2026-12-21T13:00:00.000Z",
        closedByAdminName: "Bruna Lima",
      }),
      "closedBy",
      "autoCloseAt",
    );
    get.mockResolvedValue(ok({ items: [raw], counts: { open: 0, answered: 0, closed: 1 } }));
    const [item] = (await listSupportRequests("closed")).items;
    expect(item.closedBy).toBeNull();
    expect(item.autoCloseAt).toBeNull();
    expect(item.closedByAdminName).toBe("Bruna Lima");

    const detail = supportRequestDetail();
    get.mockResolvedValue(
      ok({ ...detail, request: without(detail.request, "closedBy", "autoCloseAt") }),
    );
    const out = await getSupportRequest("req-1");
    expect(out.request.closedBy).toBeNull();
    expect(out.request.autoCloseAt).toBeNull();
  });

  it("fatia 2: lê quem encerrou e a data do encerramento sozinho; valor novo passa como texto e valor que não é texto vira nulo sem derrubar a lista", async () => {
    get.mockResolvedValue(
      ok({
        items: [
          supportRequestItem({
            id: "a",
            status: "ANSWERED",
            autoCloseAt: "2026-12-28T12:20:00.000Z",
          }),
          supportRequestItem({ id: "b", status: "CLOSED", closedBy: "REQUESTER" }),
          { ...supportRequestItem({ id: "c", status: "CLOSED" }), closedBy: "ROBO" },
          { ...supportRequestItem({ id: "d", status: "ANSWERED" }), closedBy: 42, autoCloseAt: { at: 1 } },
        ],
        counts: { open: 0, answered: 2, closed: 2 },
      }),
    );
    const { items } = await listSupportRequests("answered");
    expect(items.map((i) => i.closedBy)).toEqual([null, "REQUESTER", "ROBO", null]);
    expect(items.map((i) => i.autoCloseAt)).toEqual([
      "2026-12-28T12:20:00.000Z",
      null,
      null,
      null,
    ]);
  });

  it("detalhe: conversa, atendente e os dados da pessoa", async () => {
    get.mockResolvedValue(ok(supportRequestDetail()));
    const out = await getSupportRequest("req 1");
    expect(get).toHaveBeenCalledWith("/v1/admins/support-requests/req%201", { signal: undefined });
    expect(out.messages.map((m) => m.senderKind)).toEqual(["REQUESTER", "SUPPORT"]);
    expect(out.messages[1].senderName).toBe("Bruna Lima");
    expect(out.requester.email).toBe("ana@exemplo.com");
  });

  it("detalhe sem os dados da pessoa lança (a tela mostra o erro)", async () => {
    get.mockResolvedValue(ok(without(supportRequestDetail(), "requester")));
    await expect(getSupportRequest("req-1")).rejects.toThrow();
  });

  it("responder: envia só o texto e o id do envio, e devolve o pedido atualizado", async () => {
    post.mockResolvedValue(ok(supportRequestDetail()));
    const out = await replySupportRequest("req-1", { content: "Olá!", clientMessageId: "id-12345678" });
    expect(post).toHaveBeenCalledWith("/v1/admins/support-requests/req-1/messages", {
      content: "Olá!",
      clientMessageId: "id-12345678",
    });
    expect(out?.request.id).toBe("req-1");
  });

  it("encerrar: sem corpo, na rota de encerrar", async () => {
    post.mockResolvedValue(ok(supportRequestDetail()));
    await closeSupportRequest("req-1");
    expect(post).toHaveBeenCalledWith("/v1/admins/support-requests/req-1/close", undefined);
  });

  it("escrita que a API gravou com resposta fora do formato devolve null (não vira erro)", async () => {
    post.mockResolvedValue(ok({ request: "x" }));
    await expect(
      replySupportRequest("req-1", { content: "Olá!", clientMessageId: "id-12345678" }),
    ).resolves.toBeNull();
    await expect(closeSupportRequest("req-1")).resolves.toBeNull();
  });

  it("escrita recusada pela API continua lançando", async () => {
    post.mockRejectedValue(new Error("409"));
    await expect(closeSupportRequest("req-1")).rejects.toThrow("409");
  });

  it("vagas recentes: rota do módulo de bares e restaurantes, pelo id do usuário, com limite 5", async () => {
    get.mockResolvedValue(ok({ items: [recentVacancy({ tzShiftMinutes: 60 }), recentVacancy({ candidacyId: "cand-2" })] }));
    const out = await getUserRecentVacancies("user 1");
    expect(get).toHaveBeenCalledWith(
      "/v1/bars-restaurants/admin/users/user%201/recent-vacancies",
      { params: { limit: 5 }, signal: undefined },
    );
    expect(out.map((v) => v.tzShiftMinutes)).toEqual([60, 0]);
    expect(out[0].companyName).toBe("Bar do Zé");
  });

  it("vagas recentes: situação nova passa como texto, serviço ausente vira null e formato errado lança", async () => {
    const semServico = without(recentVacancy({ candidacyStatus: "NOVA" }), "jobStatus", "tzShiftMinutes");
    get.mockResolvedValue(ok({ items: [semServico] }));
    const [item] = await getUserRecentVacancies("user-1");
    expect(item.candidacyStatus).toBe("NOVA");
    expect(item.jobStatus).toBeNull();
    expect(item.tzShiftMinutes).toBeUndefined();
    get.mockResolvedValue(ok({ items: [{ vacancyId: "v" }] }));
    await expect(getUserRecentVacancies("user-1")).rejects.toThrow();
  });
});
