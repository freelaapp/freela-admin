import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
// O prefixo de cada cliente entra na chamada, para o teste conferir a rota inteira. A configuração
// do `post` (cabeçalho, tempo) só entra quando a chamada manda uma.
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: (prefix: string) => ({
    get: (path: string, config?: unknown) => get(`${prefix}${path}`, config),
    post: (path: string, body?: unknown, config?: unknown) =>
      config === undefined
        ? post(`${prefix}${path}`, body)
        : post(`${prefix}${path}`, body, config),
  }),
}));

import {
  closeSupportRequest,
  getCompanyPublishedVacancies,
  getSupportAttachmentUrl,
  getSupportRequest,
  getUserRecentVacancies,
  listSupportRequests,
  replySupportRequest,
  uploadSupportAttachment,
} from "./support-requests-api";
import {
  companySupportRequestDetail,
  publishedCompany,
  publishedVacancy,
  recentVacancy,
  supportAttachment,
  supportAttachmentRules,
  supportRequestCompany,
  supportRequestDetail,
  supportRequestItem,
  supportRequestMessage,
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

describe("support-requests-api: fatia 3 (pedido de empresa)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("API antiga (sem requesterCapacity, companyName e company): lista e detalhe continuam valendo, com os três nulos", async () => {
    const raw = without(supportRequestItem(), "requesterCapacity", "companyName");
    get.mockResolvedValue(ok({ items: [raw], counts: { open: 1, answered: 0, closed: 0 } }));
    const [item] = (await listSupportRequests("open")).items;
    expect(item.requesterCapacity).toBeNull();
    expect(item.companyName).toBeNull();
    expect(item.requesterRole).toBe("PROVIDER");

    const detail = supportRequestDetail();
    get.mockResolvedValue(
      ok({
        ...without(detail, "company"),
        request: without(detail.request, "requesterCapacity", "companyName"),
      }),
    );
    const out = await getSupportRequest("req-1");
    expect(out.company).toBeNull();
    expect(out.request.requesterCapacity).toBeNull();
    expect(out.request.companyName).toBeNull();
    expect(out.requester.userId).toBe("user-1");
  });

  it("API nova: o item traz a condição e o nome da loja; valor novo passa como texto e valor que não é texto vira nulo", async () => {
    get.mockResolvedValue(
      ok({
        items: [
          supportRequestItem({
            id: "a",
            requesterRole: "CONTRACTOR",
            requesterCapacity: "STORE_MEMBER",
            companyName: "Bar do Zé",
          }),
          { ...supportRequestItem({ id: "b", requesterRole: "CONTRACTOR" }), requesterCapacity: "SOCIO" },
          { ...supportRequestItem({ id: "c" }), requesterCapacity: 7, companyName: { name: "x" } },
          supportRequestItem({ id: "d" }),
        ],
        counts: { open: 4, answered: 0, closed: 0 },
      }),
    );
    const { items } = await listSupportRequests("open");
    expect(items.map((i) => i.requesterCapacity)).toEqual(["STORE_MEMBER", "SOCIO", null, null]);
    expect(items.map((i) => i.companyName)).toEqual(["Bar do Zé", null, null, null]);
  });

  it("detalhe de empresa: lê o bloco company inteiro", async () => {
    get.mockResolvedValue(ok(companySupportRequestDetail()));
    const out = await getSupportRequest("req-1");
    expect(out.request.requesterRole).toBe("CONTRACTOR");
    expect(out.company).toEqual(supportRequestCompany());
  });

  it("bloco company sem loja (empresa sem linha em shared.stores): campos nulos, sem erro", async () => {
    const detail = companySupportRequestDetail();
    get.mockResolvedValue(
      ok({
        ...detail,
        company: {
          contractorUserId: "company-user-1",
          capacity: "OWNER",
          storeId: null,
          name: null,
          cnpj: null,
          isActive: null,
          networkName: null,
        },
      }),
    );
    const out = await getSupportRequest("req-1");
    expect(out.company).toEqual({
      contractorUserId: "company-user-1",
      capacity: "OWNER",
      storeId: null,
      name: null,
      cnpj: null,
      isActive: null,
      networkName: null,
    });
  });

  it("bloco company fora do formato vira nulo sem derrubar a conversa", async () => {
    const detail = companySupportRequestDetail();
    for (const company of [{ name: "Bar do Zé" }, "Bar do Zé", { contractorUserId: "" }]) {
      get.mockResolvedValue(ok({ ...detail, company }));
      const out = await getSupportRequest("req-1");
      expect(out.company).toBeNull();
      expect(out.messages).toHaveLength(2);
    }
    // Campo torto dentro de um bloco bom: só ele vira nulo.
    get.mockResolvedValue(
      ok({ ...detail, company: { ...supportRequestCompany(), isActive: "sim", cnpj: 123 } }),
    );
    const out = await getSupportRequest("req-1");
    expect(out.company?.contractorUserId).toBe("company-user-1");
    expect(out.company?.isActive).toBeNull();
    expect(out.company?.cnpj).toBeNull();
  });

  it("vagas publicadas: rota nova do módulo de bares e restaurantes, pelo id da empresa, com limite 5", async () => {
    get.mockResolvedValue(
      ok({
        company: publishedCompany(),
        items: [publishedVacancy(), publishedVacancy({ vacancyId: "vac-11", tzShiftMinutes: 60 })],
      }),
    );
    const out = await getCompanyPublishedVacancies("company user 1");
    expect(get).toHaveBeenCalledWith(
      "/v1/bars-restaurants/admin/users/company%20user%201/published-vacancies",
      { params: { limit: 5 }, signal: undefined },
    );
    expect(out.company).toEqual(publishedCompany());
    expect(out.items.map((v) => v.vacancyId)).toEqual(["vac-10", "vac-11"]);
    expect(out.items.map((v) => v.tzShiftMinutes)).toEqual([0, 60]);
    expect(out.items[0].publishedByUserId).toBe("user-1");
  });

  it("vagas publicadas: id sem cadastro de empresa (company nulo, lista vazia) e campos ausentes viram nulo", async () => {
    get.mockResolvedValue(ok({ company: null, items: [] }));
    await expect(getCompanyPublishedVacancies("x")).resolves.toEqual({ company: null, items: [] });

    const semCampos = without(
      publishedVacancy(),
      "title",
      "jobStatus",
      "linkOnly",
      "lotId",
      "publishedByUserId",
      "tzShiftMinutes",
      "createdAt",
    );
    get.mockResolvedValue(ok({ items: [semCampos] }));
    const out = await getCompanyPublishedVacancies("company-user-1");
    expect(out.company).toBeNull();
    expect(out.items[0]).toMatchObject({
      vacancyId: "vac-10",
      title: "",
      jobStatus: null,
      linkOnly: null,
      lotId: null,
      publishedByUserId: null,
      createdAt: null,
    });
    expect(out.items[0].tzShiftMinutes).toBeUndefined();
  });

  it("vagas publicadas: cadastro torto vira nulo; vaga sem id ou lista que não é lista lança", async () => {
    get.mockResolvedValue(ok({ company: { companyName: "x" }, items: [publishedVacancy()] }));
    const out = await getCompanyPublishedVacancies("company-user-1");
    expect(out.company).toBeNull();
    expect(out.items).toHaveLength(1);

    get.mockResolvedValue(ok({ company: null, items: [{ title: "Garçom" }] }));
    await expect(getCompanyPublishedVacancies("company-user-1")).rejects.toThrow();
    get.mockResolvedValue(ok({ company: null, items: "x" }));
    await expect(getCompanyPublishedVacancies("company-user-1")).rejects.toThrow();
  });
});

describe("support-requests-api: anexos (04-suporte-anexos.md)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("API de antes (sem attachments e sem attachmentRules): o detalhe é lido sem erro, com lista vazia e sem regras", async () => {
    const detail = supportRequestDetail();
    get.mockResolvedValue(
      ok({
        ...without(detail, "attachmentRules"),
        messages: detail.messages.map((m) => without(m, "attachments")),
      }),
    );
    const out = await getSupportRequest("req-1");
    expect(out.messages.map((m) => m.attachments)).toEqual([[], []]);
    expect(out.attachmentRules).toBeNull();
  });

  it("lê os anexos de cada mensagem e as regras; anexo torto sai sozinho e regras tortas valem como desligadas", async () => {
    const detail = supportRequestDetail({
      messages: [
        supportRequestMessage({
          attachments: [
            supportAttachment(),
            { id: "torto" } as never,
            supportAttachment({ id: "att-2", kind: "PDF", width: null, height: null }),
          ],
        }),
      ],
      attachmentRules: supportAttachmentRules({ maxPerMessage: 2 }),
    });
    get.mockResolvedValue(ok(detail));
    const out = await getSupportRequest("req-1");
    expect(out.messages[0].attachments).toEqual([
      supportAttachment(),
      supportAttachment({ id: "att-2", kind: "PDF", width: null, height: null }),
    ]);
    expect(out.attachmentRules).toEqual(supportAttachmentRules({ maxPerMessage: 2 }));

    get.mockResolvedValue(
      ok({ ...detail, attachmentRules: { maxFileBytes: "5MB" }, messages: [{ ...detail.messages[0], attachments: "x" }] }),
    );
    const torto = await getSupportRequest("req-1");
    expect(torto.attachmentRules).toBeNull();
    expect(torto.messages[0].attachments).toEqual([]);
  });

  it("um campo a mais no anexo (endereço, caminho) não passa para a tela", async () => {
    get.mockResolvedValue(
      ok(
        supportRequestDetail({
          messages: [
            supportRequestMessage({
              attachments: [
                { ...supportAttachment(), url: "https://s3/x", key: "freela/documents/x" } as never,
              ],
            }),
          ],
        }),
      ),
    );
    const out = await getSupportRequest("req-1");
    expect(out.messages[0].attachments[0]).toEqual(supportAttachment());
    expect(JSON.stringify(out)).not.toContain("freela/");
  });

  it("responder sem foto: o corpo não leva a chave attachmentIds, nem vazia", async () => {
    post.mockResolvedValue(ok(supportRequestDetail()));
    await replySupportRequest("req-1", { content: "Olá!", clientMessageId: "id-12345678" });
    await replySupportRequest("req-1", {
      content: "Olá!",
      clientMessageId: "id-12345678",
      attachmentIds: [],
    });
    for (const [, body] of post.mock.calls) {
      expect(Object.keys(body as object).sort()).toEqual(["clientMessageId", "content"]);
    }
  });

  it("responder com fotos: manda os ids na ordem", async () => {
    post.mockResolvedValue(ok(supportRequestDetail()));
    await replySupportRequest("req-1", {
      content: "Segue o print.",
      clientMessageId: "id-12345678",
      attachmentIds: ["att-2", "att-1"],
    });
    expect(post).toHaveBeenCalledWith("/v1/admins/support-requests/req-1/messages", {
      content: "Segue o print.",
      clientMessageId: "id-12345678",
      attachmentIds: ["att-2", "att-1"],
    });
  });

  it("enviar foto: rota do Admin com o id do envio, uma parte `file` com nome fixo, multipart e 120 s; devolve o anexo", async () => {
    post.mockResolvedValue(ok(supportAttachment()));
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
    const out = await uploadSupportAttachment(blob, "id:1.a_b-c");
    expect(out).toEqual(supportAttachment());
    const [path, body, config] = post.mock.calls[0];
    expect(path).toBe("/v1/admins/support-requests/attachments?clientAttachmentId=id%3A1.a_b-c");
    expect(config).toEqual({
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 120_000,
    });
    const form = body as FormData;
    expect([...form.keys()]).toEqual(["file"]);
    const file = form.get("file") as File;
    expect(file.name).toBe("anexo.jpg");
    expect(file.size).toBe(3);
  });

  it("enviar foto: resposta fora do formato lança; recusa da API continua lançando", async () => {
    post.mockResolvedValue(ok({ id: "att-1" }));
    await expect(uploadSupportAttachment(new Blob(["x"]), "id-12345678")).rejects.toThrow();
    post.mockRejectedValue(new Error("415"));
    await expect(uploadSupportAttachment(new Blob(["x"]), "id-12345678")).rejects.toThrow("415");
  });

  it("link de um anexo: rota do pedido e do anexo; devolve só o endereço", async () => {
    get.mockResolvedValue(ok({ url: "https://s3.exemplo/assinado?x=1", expiresInSeconds: 300 }));
    const out = await getSupportAttachmentUrl("req 1", "att/1");
    expect(get).toHaveBeenCalledWith(
      "/v1/admins/support-requests/req%201/attachments/att%2F1/url",
      undefined,
    );
    expect(out).toEqual({ url: "https://s3.exemplo/assinado?x=1" });
    get.mockResolvedValue(ok({ expiresInSeconds: 300 }));
    await expect(getSupportAttachmentUrl("req-1", "att-1")).rejects.toThrow();
  });
});
