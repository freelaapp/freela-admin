import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import { takeSearch } from "@/modules/shared/application/search-handoff";
import {
  SUPPORT_REQUEST_ALREADY_CLOSED,
  accountStatusLabel,
  assignedLabel,
  autoCloseLabel,
  canCloseSupportRequest,
  canReplySupportRequest,
  closedLabel,
  companyBlockView,
  isPublishedVacanciesUnavailable,
  isSupportRequestNotFound,
  isSupportRequestsDisabled,
  lastMessageLine,
  messageAuthorLabel,
  messageCountLabel,
  momentLabel,
  publishedByRequester,
  publishedVacancySituation,
  recentVacancyHref,
  recentVacancySituation,
  recentVacancyWhen,
  registeredLabel,
  requesterCapacityLabel,
  requesterKindLabel,
  requesterNameLabel,
  requesterPlaceLabel,
  requesterProfileLink,
  requesterRoleLabel,
  supportRequestEmptyLabel,
  supportRequestStatusLabel,
  supportRequestTabLabel,
  supportRequestWriteErrorMessage,
  waitingLabel,
} from "./support-requests-presentation";
import {
  brt,
  publishedCompany,
  publishedVacancy,
  recentVacancy,
  supportRequestCompany,
  supportRequestItem,
  supportRequestMessage,
  supportRequester,
} from "./support-requests.test-fixtures";

function http(status: number, code?: string, message = "x") {
  return new AxiosError(String(status), "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message } } : { message: "Cannot GET /v1/admins/support-requests" },
  });
}

const now = brt("2026-12-21T11:05:00");

describe("solicitações ligadas ou não", () => {
  it("404 FEATURE_DISABLED e 404 de API sem a rota = desligadas; pedido não encontrado não", () => {
    expect(isSupportRequestsDisabled(http(404, "FEATURE_DISABLED"))).toBe(true);
    expect(isSupportRequestsDisabled(http(404))).toBe(true);
    expect(isSupportRequestsDisabled(http(404, "SUPPORT_REQUEST_NOT_FOUND"))).toBe(false);
    expect(isSupportRequestsDisabled(http(500, "INTERNAL"))).toBe(false);
    expect(isSupportRequestsDisabled(new Error("rede"))).toBe(false);
  });

  it("pedido não encontrado é só o 404 com o código do pedido", () => {
    expect(isSupportRequestNotFound(http(404, "SUPPORT_REQUEST_NOT_FOUND"))).toBe(true);
    expect(isSupportRequestNotFound(http(404, "FEATURE_DISABLED"))).toBe(false);
    expect(isSupportRequestNotFound(new Error("rede"))).toBe(false);
  });
});

describe("textos da lista", () => {
  it("abas com contador quando a lista chegou; sem contador antes", () => {
    const counts = { open: 3, answered: 12, closed: 0 };
    expect(supportRequestTabLabel("open", counts)).toBe("Abertas 3");
    expect(supportRequestTabLabel("answered", counts)).toBe("Respondidas 12");
    expect(supportRequestTabLabel("closed", counts)).toBe("Encerradas 0");
    expect(supportRequestTabLabel("open", undefined)).toBe("Abertas");
  });

  it("vazio de cada aba e etiqueta de cada estado", () => {
    expect(supportRequestEmptyLabel("open")).toBe("Nenhuma solicitação esperando resposta.");
    expect(supportRequestEmptyLabel("answered")).toBe("Nenhuma solicitação respondida.");
    expect(supportRequestEmptyLabel("closed")).toBe(
      "Nenhuma solicitação encerrada nos últimos 30 dias.",
    );
    expect(supportRequestStatusLabel("OPEN")).toBe("Esperando resposta");
    expect(supportRequestStatusLabel("ANSWERED")).toBe("Respondida");
    expect(supportRequestStatusLabel("CLOSED")).toBe("Encerrada");
  });

  it("quem abriu: Freelancer; papel desconhecido sai como veio; conta sem nome ganha um texto", () => {
    expect(requesterRoleLabel("PROVIDER")).toBe("Freelancer");
    expect(requesterRoleLabel("CONTRACTOR")).toBe("Empresa");
    expect(requesterRoleLabel("OUTRO")).toBe("OUTRO");
    expect(requesterNameLabel("Ana Souza")).toBe("Ana Souza");
    expect(requesterNameLabel(null)).toBe("Pessoa sem nome no cadastro");
    expect(requesterNameLabel("  ")).toBe("Pessoa sem nome no cadastro");
  });

  it("esperando há: minutos, horas e dias", () => {
    expect(waitingLabel(brt("2026-12-21T11:04:40").toISOString(), now)).toBe(
      "esperando há menos de 1 min",
    );
    expect(waitingLabel(brt("2026-12-21T10:53:00").toISOString(), now)).toBe("esperando há 12 min");
    expect(waitingLabel(brt("2026-12-21T09:00:00").toISOString(), now)).toBe("esperando há 2h05");
    expect(waitingLabel(brt("2026-12-21T08:05:00").toISOString(), now)).toBe("esperando há 3h");
    expect(waitingLabel(brt("2026-12-20T09:00:00").toISOString(), now)).toBe("esperando há 1 dia");
    expect(waitingLabel(brt("2026-12-18T09:00:00").toISOString(), now)).toBe("esperando há 3 dias");
    expect(waitingLabel(null, now)).toBeNull();
    expect(waitingLabel("não é data", now)).toBeNull();
  });

  it("quando: hoje, ontem e outro dia, em Brasília", () => {
    expect(momentLabel(brt("2026-12-21T09:20:00").toISOString(), now)).toBe("hoje às 9h20");
    expect(momentLabel(brt("2026-12-20T18:00:00").toISOString(), now)).toBe("ontem às 18h");
    expect(momentLabel(brt("2026-12-14T09:00:00").toISOString(), now)).toBe("seg 14/12 às 9h");
    expect(momentLabel(null, now)).toBeNull();
    expect(momentLabel("x", now)).toBeNull();
  });

  it("com quem está, como terminou, a última mensagem e a contagem", () => {
    expect(assignedLabel(supportRequestItem({ assignedAdminName: "Bruna Lima" }))).toBe(
      "Com Bruna Lima",
    );
    expect(assignedLabel(supportRequestItem())).toBeNull();
    const closed = supportRequestItem({
      status: "CLOSED",
      closedAt: brt("2026-12-21T10:00:00").toISOString(),
      closedByAdminName: "Bruna Lima",
    });
    expect(closedLabel(closed, now)).toBe("Encerrada por Bruna Lima, hoje às 10h");
    expect(closedLabel({ ...closed, closedByAdminName: null }, now)).toBe("Encerrada, hoje às 10h");
    expect(closedLabel(supportRequestItem(), now)).toBeNull();
    expect(lastMessageLine(supportRequestItem())).toBe(
      "Trabalhei no sábado e o valor ainda não caiu.",
    );
    expect(
      lastMessageLine(
        supportRequestItem({ lastMessagePreview: "Já conferi.", lastMessageSenderKind: "SUPPORT" }),
      ),
    ).toBe("Suporte: Já conferi.");
    expect(lastMessageLine(supportRequestItem({ lastMessagePreview: null }))).toBeNull();
    expect(messageCountLabel(1)).toBe("1 mensagem");
    expect(messageCountLabel(4)).toBe("4 mensagens");
  });
});

describe("fatia 2: quem encerrou, encerramento sozinho e pedido já encerrado", () => {
  const closedAt = brt("2026-12-21T10:00:00").toISOString();
  const closed = supportRequestItem({ status: "CLOSED", closedAt });

  it("como terminou, conforme quem encerrou", () => {
    expect(closedLabel({ ...closed, closedBy: "REQUESTER" }, now)).toBe(
      "Encerrada pela pessoa, hoje às 10h",
    );
    // Nome de atendente que venha junto não entra: quem encerrou foi a pessoa.
    expect(
      closedLabel({ ...closed, closedBy: "REQUESTER", closedByAdminName: "Bruna Lima" }, now),
    ).toBe("Encerrada pela pessoa, hoje às 10h");
    expect(
      closedLabel(
        { ...closed, closedBy: "AUTO", closedAt: brt("2026-12-21T07:30:00").toISOString() },
        now,
      ),
    ).toBe("Encerrada sozinha (7 dias sem resposta da pessoa), hoje às 7h30");
    expect(closedLabel({ ...closed, closedBy: "REQUESTER", closedAt: null }, now)).toBe(
      "Encerrada pela pessoa",
    );
  });

  it("suporte, pedido antigo sem o campo e valor novo: o texto de antes", () => {
    const withAdmin = { ...closed, closedByAdminName: "Bruna Lima" };
    expect(closedLabel({ ...withAdmin, closedBy: "SUPPORT" }, now)).toBe(
      "Encerrada por Bruna Lima, hoje às 10h",
    );
    expect(closedLabel({ ...withAdmin, closedBy: null }, now)).toBe(
      "Encerrada por Bruna Lima, hoje às 10h",
    );
    expect(closedLabel({ ...withAdmin, closedBy: "OUTRO" }, now)).toBe(
      "Encerrada por Bruna Lima, hoje às 10h",
    );
    expect(closedLabel({ ...closed, closedBy: null }, now)).toBe("Encerrada, hoje às 10h");
    // Pedido que não está encerrado não tem texto de encerramento, qualquer que seja o campo.
    expect(closedLabel({ ...supportRequestItem({ status: "ANSWERED" }), closedBy: "AUTO" }, now)).toBeNull();
  });

  it("Encerra sozinha em…: só em pedido respondido, com o dia de Brasília", () => {
    const answered = supportRequestItem({
      status: "ANSWERED",
      autoCloseAt: brt("2026-12-28T09:20:00").toISOString(),
    });
    expect(autoCloseLabel(answered)).toBe("Encerra sozinha em 28/12 se a pessoa não responder.");
    // 23h30 de Brasília já é dia 29 em UTC: vale o dia de Brasília.
    expect(
      autoCloseLabel({ ...answered, autoCloseAt: brt("2026-12-28T23:30:00").toISOString() }),
    ).toBe("Encerra sozinha em 28/12 se a pessoa não responder.");
    expect(autoCloseLabel({ ...answered, autoCloseAt: null })).toBeNull();
    expect(autoCloseLabel({ ...answered, autoCloseAt: "não é data" })).toBeNull();
    expect(autoCloseLabel({ ...answered, status: "OPEN" })).toBeNull();
    expect(autoCloseLabel({ ...answered, status: "CLOSED" })).toBeNull();
  });

  it("recusa 409 de pedido já encerrado: texto curto para o atendente; outros erros como antes", () => {
    expect(SUPPORT_REQUEST_ALREADY_CLOSED).toBe("Esta solicitação já foi encerrada.");
    // A frase da API fala com a pessoa ("Abra uma nova…"): o Admin troca pela dele.
    const closedError = http(
      409,
      "SUPPORT_REQUEST_CLOSED",
      "Esta solicitação já foi encerrada. Abra uma nova se ainda precisar de ajuda.",
    );
    expect(supportRequestWriteErrorMessage(closedError, "padrão")).toBe(
      "Esta solicitação já foi encerrada.",
    );
    expect(
      supportRequestWriteErrorMessage(
        http(409, "SUPPORT_MESSAGE_ID_CONFLICT", "Não foi possível enviar a mensagem. Tente de novo."),
        "padrão",
      ),
    ).toBe("Não foi possível enviar a mensagem. Tente de novo.");
    expect(
      supportRequestWriteErrorMessage(
        http(422, "SUPPORT_REQUEST_REPLY_REQUIRED", "Responda à pessoa antes de encerrar a solicitação."),
        "padrão",
      ),
    ).toBe("Responda à pessoa antes de encerrar a solicitação.");
    expect(supportRequestWriteErrorMessage(new Error("rede"), "padrão")).toBe("padrão");
  });
});

describe("textos da conversa", () => {
  it("autor: o atendente pelo nome fotografado; a pessoa pelo nome do cadastro", () => {
    const fromSupport = supportRequestMessage({ senderKind: "SUPPORT", senderName: "Bruna Lima" });
    expect(messageAuthorLabel(fromSupport, "Ana Souza")).toBe("Bruna Lima");
    expect(messageAuthorLabel({ ...fromSupport, senderName: null }, "Ana Souza")).toBe("Suporte");
    expect(messageAuthorLabel(supportRequestMessage(), "Ana Souza")).toBe("Ana Souza");
    expect(messageAuthorLabel(supportRequestMessage(), null)).toBe("Pessoa sem nome no cadastro");
  });

  it("encerrar só depois de responder; responder só em pedido vivo e abaixo de 100 mensagens", () => {
    expect(canCloseSupportRequest("OPEN")).toBe(false);
    expect(canCloseSupportRequest("ANSWERED")).toBe(true);
    expect(canCloseSupportRequest("CLOSED")).toBe(false);
    expect(canReplySupportRequest({ status: "OPEN", messageCount: 99 })).toBe(true);
    expect(canReplySupportRequest({ status: "ANSWERED", messageCount: 100 })).toBe(false);
    expect(canReplySupportRequest({ status: "CLOSED", messageCount: 2 })).toBe(false);
  });
});

describe("painel da pessoa", () => {
  it("cidade, situação da conta e data do cadastro", () => {
    expect(requesterPlaceLabel(supportRequester())).toBe("Campinas / SP");
    expect(requesterPlaceLabel(supportRequester({ state: null }))).toBe("Campinas");
    expect(requesterPlaceLabel(supportRequester({ city: null, state: null }))).toBeNull();
    expect(accountStatusLabel(supportRequester())).toBe("Conta ativa");
    expect(accountStatusLabel(supportRequester({ isActive: false }))).toBe("Conta desativada");
    expect(accountStatusLabel(supportRequester({ accountStatus: "PENDING_DELETION" }))).toBe(
      "Exclusão da conta pedida",
    );
    expect(accountStatusLabel(supportRequester({ accountStatus: "DELETED" }))).toBe("Conta excluída");
    expect(accountStatusLabel(supportRequester({ accountStatus: "NOVO" }))).toBe("NOVO");
    expect(accountStatusLabel(supportRequester({ accountStatus: null }))).toBeNull();
    expect(registeredLabel(brt("2026-03-12T10:00:00").toISOString())).toBe("Cadastro em 12/03/2026");
    expect(registeredLabel(null)).toBeNull();
    expect(registeredLabel("x")).toBeNull();
  });

  it("link do cadastro: Usuários filtrado pelo e-mail; sem e-mail, pelo telefone; sem os dois, nada", () => {
    const opened = (requester: ReturnType<typeof supportRequester>) => {
      const link = requesterProfileLink(requester)!;
      link.onClick({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false });
      return [link.href, takeSearch("/usuarios")];
    };
    // Nem o e-mail nem o telefone vão no endereço.
    expect(opened(supportRequester())).toEqual(["/usuarios", "ana@exemplo.com"]);
    expect(opened(supportRequester({ email: null }))).toEqual(["/usuarios", "+5511988887777"]);
    expect(requesterProfileLink(supportRequester({ email: null, phone: null }))).toBeNull();
  });
});

describe("vagas recentes", () => {
  it("link para a vaga em Vagas Empresa", () => {
    expect(recentVacancyHref("vac 1")).toBe("/jobs?vaga=vac%201");
  });

  it("dia e horas na hora de parede da vaga, sem somar o deslocamento do fuso", () => {
    expect(recentVacancyWhen(recentVacancy())).toBe("19/12/2026 · 18:00 às 23:00");
    // Vaga de Manaus (60 min): a hora mostrada é a mesma que a empresa digitou.
    expect(recentVacancyWhen(recentVacancy({ tzShiftMinutes: 60 }))).toBe(
      "19/12/2026 · 18:00 às 23:00",
    );
    expect(recentVacancyWhen(recentVacancy({ endTime: null }))).toBe("19/12/2026 · 18:00");
    expect(recentVacancyWhen(recentVacancy({ startTime: null, endTime: null }))).toBe("19/12/2026");
    expect(recentVacancyWhen(recentVacancy({ date: null, startTime: null }))).toBe("—");
  });

  it("situação da candidatura e da vaga", () => {
    expect(recentVacancySituation(recentVacancy())).toBe("Candidatura: Aceita · Vaga: Concluída");
    expect(
      recentVacancySituation(
        recentVacancy({ candidacyStatus: "PENDING", vacancyStatus: "OPEN", jobStatus: null }),
      ),
    ).toBe("Candidatura: Aguardando · Vaga: Aberta");
    expect(
      recentVacancySituation(
        recentVacancy({ candidacyStatus: "WITHDRAWN", vacancyStatus: "CLOSED", jobStatus: "SCHEDULED" }),
      ),
    ).toBe("Candidatura: Desistiu · Vaga: Agendada");
  });
});

describe("fatia 3: pedido de empresa", () => {
  it("Abriu como: os quatro rótulos; freelancer (nulo ou vazio) não tem; valor novo sai como veio", () => {
    expect(requesterCapacityLabel("OWNER")).toBe("Dono da conta");
    expect(requesterCapacityLabel("NETWORK_OWNER")).toBe("Dono da rede, dentro da loja");
    expect(requesterCapacityLabel("STORE_MEMBER")).toBe("Usuário da loja");
    expect(requesterCapacityLabel("EMPLOYEE")).toBe("Gerente (login de funcionário)");
    expect(requesterCapacityLabel(null)).toBeNull();
    expect(requesterCapacityLabel(undefined)).toBeNull();
    expect(requesterCapacityLabel("  ")).toBeNull();
    expect(requesterCapacityLabel("SOCIO")).toBe("SOCIO");
  });

  it("quem abriu: Empresa com o nome da loja; sem o nome, só Empresa; freelancer como antes", () => {
    expect(requesterKindLabel("CONTRACTOR", "Bar do Zé")).toBe("Empresa · Bar do Zé");
    expect(requesterKindLabel("CONTRACTOR", "  ")).toBe("Empresa");
    expect(requesterKindLabel("CONTRACTOR", null)).toBe("Empresa");
    expect(requesterKindLabel("PROVIDER", null)).toBe("Freelancer");
    // Nome de loja num pedido de freelancer (não deveria vir): ignorado.
    expect(requesterKindLabel("PROVIDER", "Bar do Zé")).toBe("Freelancer");
  });

  it("bloco Empresa com o pedido e a rota nova: tudo preenchido", () => {
    expect(companyBlockView(supportRequestCompany(), publishedCompany())).toEqual({
      name: "Bar do Zé",
      cnpj: "12.345.678/0001-90",
      network: "Zé Bares",
      situation: "Ativa",
      capacity: "Usuário da loja",
      corporateReason: "Zé Comércio de Bebidas Ltda",
      contactName: "José Lima",
      contactPhone: "+5511977776666",
      contactEmail: "contato@bardoze.com",
      place: "Campinas / SP",
    });
  });

  it("bloco Empresa só com o pedido (rota nova ainda não chegou ou falhou): o que veio do pedido", () => {
    expect(companyBlockView(supportRequestCompany({ isActive: false }), null)).toEqual({
      name: "Bar do Zé",
      cnpj: "12.345.678/0001-90",
      network: "Zé Bares",
      situation: "Desativada",
      capacity: "Usuário da loja",
      corporateReason: null,
      contactName: null,
      contactPhone: null,
      contactEmail: null,
      place: null,
    });
  });

  it("empresa sem linha em shared.stores: nome, CNPJ e situação vêm da rota nova; rede fica sem dizer", () => {
    const company = supportRequestCompany({
      capacity: "OWNER",
      storeId: null,
      name: null,
      cnpj: null,
      isActive: null,
      networkName: null,
    });
    const view = companyBlockView(company, publishedCompany({ companyName: "Zé do Bar", isActive: false }));
    expect(view.name).toBe("Zé do Bar");
    expect(view.cnpj).toBe("12.345.678/0001-90");
    expect(view.situation).toBe("Desativada");
    expect(view.network).toBeNull();
    expect(view.capacity).toBe("Dono da conta");

    const nada = companyBlockView(company, null);
    expect(nada.name).toBe("Empresa sem nome no cadastro");
    expect(nada.cnpj).toBeNull();
    expect(nada.situation).toBeNull();
  });

  it("loja sem rede: Sem rede; cidade só com uma das partes", () => {
    const view = companyBlockView(
      supportRequestCompany({ networkName: null }),
      publishedCompany({ uf: null }),
    );
    expect(view.network).toBe("Sem rede");
    expect(view.place).toBe("Campinas");
  });

  it("vaga publicada: situação da vaga e a marca de quem publicou", () => {
    expect(publishedVacancySituation(publishedVacancy())).toBe("Vaga: Aberta");
    expect(
      publishedVacancySituation(publishedVacancy({ vacancyStatus: "CLOSED", jobStatus: "COMPLETED" })),
    ).toBe("Vaga: Concluída");
    expect(
      publishedVacancySituation(publishedVacancy({ vacancyStatus: "CANCELLED_BY_CONTRACTOR" })),
    ).toBe("Vaga: Cancelada pela empresa");
    expect(publishedByRequester(publishedVacancy(), "user-1")).toBe(true);
    expect(publishedByRequester(publishedVacancy({ publishedByUserId: "user-2" }), "user-1")).toBe(
      false,
    );
    expect(publishedByRequester(publishedVacancy({ publishedByUserId: null }), "user-1")).toBe(false);
    expect(publishedByRequester(publishedVacancy({ publishedByUserId: "" }), "")).toBe(false);
  });

  it("rota nova fora do ar: só o 404 conta como fora do ar", () => {
    expect(isPublishedVacanciesUnavailable(http(404))).toBe(true);
    expect(isPublishedVacanciesUnavailable(http(404, "FEATURE_DISABLED"))).toBe(true);
    expect(isPublishedVacanciesUnavailable(http(500))).toBe(false);
    expect(isPublishedVacanciesUnavailable(new Error("Network Error"))).toBe(false);
  });
});
