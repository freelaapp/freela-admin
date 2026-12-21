import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import {
  accountStatusLabel,
  assignedLabel,
  canCloseSupportRequest,
  canReplySupportRequest,
  closedLabel,
  isSupportRequestNotFound,
  isSupportRequestsDisabled,
  lastMessageLine,
  messageAuthorLabel,
  messageCountLabel,
  momentLabel,
  recentVacancyHref,
  recentVacancySituation,
  recentVacancyWhen,
  registeredLabel,
  requesterNameLabel,
  requesterPlaceLabel,
  requesterProfileHref,
  requesterRoleLabel,
  supportRequestEmptyLabel,
  supportRequestStatusLabel,
  supportRequestTabLabel,
  waitingLabel,
} from "./support-requests-presentation";
import {
  brt,
  recentVacancy,
  supportRequestItem,
  supportRequestMessage,
  supportRequester,
} from "./support-requests.test-fixtures";

function http(status: number, code?: string) {
  return new AxiosError(String(status), "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "x" } } : { message: "Cannot GET /v1/admins/support-requests" },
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
    expect(requesterProfileHref(supportRequester())).toBe("/usuarios?busca=ana%40exemplo.com");
    expect(requesterProfileHref(supportRequester({ email: null }))).toBe(
      "/usuarios?busca=%2B5511988887777",
    );
    expect(requesterProfileHref(supportRequester({ email: null, phone: null }))).toBeNull();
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
