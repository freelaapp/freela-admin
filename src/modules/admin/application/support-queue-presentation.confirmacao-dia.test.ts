import { describe, expect, it } from "vitest";
import {
  actionLabel,
  assumedToast,
  escalatedLabel,
  prestartKeepCopy,
  prestartNoReplyView,
  reasonLabel,
  supportCaseDay,
} from "./support-queue-presentation";
import { brt, prestartNoReplyCaseItem } from "./support-queue.test-fixtures";

/**
 * Pedido do Diego (17/12/2026): a confirmação do dia sem resposta vai para a Fila do suporte em vez
 * de tirar o freelancer da vaga. O suporte liga e decide: manter ou chamar um suplente.
 */
const NOW = brt("2026-11-07T15:10:00");

describe("Fila do suporte: confirmação do dia sem resposta (textos)", () => {
  it("selo, ação sugerida e aviso de assumir próprios (sem a mensagem A de resgate)", () => {
    const item = prestartNoReplyCaseItem();
    expect(reasonLabel(item, "16h30")).toBe("Não respondeu se vai");
    expect(actionLabel("PRESTART_NO_REPLY")).toMatch(/Ligar para o freelancer.*Manter o freelancer.*Ações da vaga/);
    expect(assumedToast("PRESTART_NO_REPLY")).not.toMatch(/mensagem A/);
    expect(assumedToast("ALL_FAILED")).toMatch(/mensagem A/);
    expect(assumedToast("NOT_ARRIVED_REVIEW")).toMatch(/decida a falta/);
  });

  it("sem resposta e ainda na vaga: resumo com o prazo, Ligar e Manter", () => {
    const view = prestartNoReplyView(prestartNoReplyCaseItem(), NOW)!;
    expect(view.summary).toBe(
      "Ana Souza não respondeu à confirmação do dia (prazo hoje às 15h) e continua na vaga. Ninguém foi chamado no lugar.",
    );
    expect(view.call).toEqual({ label: "Ligar para Ana", phone: "5511977776666" });
    expect(view.canKeep).toBe(true);
    expect(view.keep).toEqual({ candidacyId: "cand-ana", firstName: "Ana" });
  });

  it("já confirmou: sem Manter; diz que o caso fecha sozinho", () => {
    const view = prestartNoReplyView(
      prestartNoReplyCaseItem({}, { checkStatus: "CONFIRMED", answeredAt: NOW.toISOString() }),
      NOW,
    )!;
    expect(view.summary).toBe("Ana Souza confirmou a presença. O caso fecha sozinho em até 1 minuto.");
    expect(view.canKeep).toBe(false);
    expect(view.keep).toBeNull();
  });

  it("saiu da vaga (Não vou, troca): sem Manter; manda chamar suplente", () => {
    const item = prestartNoReplyCaseItem(
      {},
      {
        checkStatus: "DECLINED",
        freelancer: { candidacyId: "cand-ana", name: "Ana Souza", phone: null, stillChosen: false },
      },
    );
    const view = prestartNoReplyView(item, NOW)!;
    expect(view.summary).toMatch(/não está mais na vaga.*chame um suplente em “Ações da vaga”/);
    expect(view.canKeep).toBe(false);
    expect(view.call).toBeNull();
  });

  it.each([
    ["KEEP", "A empresa decidiu manter Ana Souza."],
    ["CALL_RESERVE", "A empresa chamou um suplente."],
    ["RELEASE", "A empresa liberou a vaga."],
  ])("a empresa já decidiu (%s): sem Manter; diz a decisão", (decision, text) => {
    const view = prestartNoReplyView(prestartNoReplyCaseItem({}, { contractorDecision: decision }), NOW)!;
    expect(view.summary).toBe(`${text} O caso fecha sozinho em até 1 minuto.`);
    expect(view.canKeep).toBe(false);
    expect(view.keep).toBeNull();
  });

  it("caso fechado: nem Ligar nem Manter", () => {
    const view = prestartNoReplyView(prestartNoReplyCaseItem({ status: "SAVED" }), NOW)!;
    expect(view.call).toBeNull();
    expect(view.canKeep).toBe(false);
  });

  it("a API não achou a confirmação: manda abrir a vaga", () => {
    const view = prestartNoReplyView(prestartNoReplyCaseItem({ prestartNoReply: null }), NOW)!;
    expect(view.summary).toMatch(/Abra a vaga/);
    expect(view.canKeep).toBe(false);
  });

  it("fora do motivo: nada", () => {
    expect(prestartNoReplyView(prestartNoReplyCaseItem({ reason: "ALL_FAILED" }), NOW)).toBeNull();
  });

  it("a confirmação de Manter diz o que acontece (aviso à empresa e o caso que fecha sozinho)", () => {
    const copy = prestartKeepCopy("Ana");
    expect(copy.title).toBe("Manter Ana na vaga?");
    expect(copy.intro).toMatch(/só depois de falar com Ana/);
    expect(copy.consequences).toEqual([
      "Vale como presença confirmada por telefone: Ana continua na vaga.",
      "A empresa recebe o aviso de que Ana confirmou.",
      "O caso fecha sozinho em até 1 minuto.",
    ]);
  });
});

describe("fluxo da vaga: quem já foi chamado e o telefone de quem chamar (campo `call`)", () => {
  const summary = (data: Parameters<typeof prestartNoReplyCaseItem>[1], overrides = {}) =>
    prestartNoReplyView(prestartNoReplyCaseItem(overrides, data), NOW)!.summary;
  const START = "Ana Souza não respondeu se vai (prazo hoje às 15h) e continua na vaga.";
  const PHONE = "Telefone de Ana: (11) 97777-6666.";
  const call = (offeredTo: string[], expiresAt: string | null, status = "OPEN") => ({
    status,
    offeredTo,
    expiresAt,
  });

  it("sem o campo (chave desligada ou API antiga): o texto de hoje", () => {
    expect(summary({ call: undefined })).toBe(
      "Ana Souza não respondeu à confirmação do dia (prazo hoje às 15h) e continua na vaga. Ninguém foi chamado no lugar.",
    );
  });

  it("`null`: não há suplente, e o telefone vai no fim", () => {
    expect(summary({ call: null })).toBe(`${START} Não há suplente. ${PHONE}`);
  });

  it("um chamado, com a hora", () => {
    expect(summary({ call: call(["João Lima"], brt("2026-11-07T15:30:00").toISOString()) })).toBe(
      `${START} Já chamamos João Lima, até 15h30. ${PHONE}`,
    );
  });

  it("dois chamados; na cidade da vaga a hora é a de lá", () => {
    const data = { call: call(["João Lima", "um suplente"], brt("2026-11-07T15:30:00").toISOString()) };
    expect(summary(data)).toBe(`${START} Já chamamos João Lima e um suplente, até 15h30. ${PHONE}`);
    expect(summary(data, { tzShiftMinutes: 60 })).toBe(
      `Ana Souza não respondeu se vai (prazo hoje às 14h) e continua na vaga. Já chamamos João Lima e um suplente, até 14h30. ${PHONE}`,
    );
  });

  it.each(["EXHAUSTED", "FILLED", "CANCELLED"])("a chamada acabou (%s): diz que acabou, sem hora", (status) => {
    expect(summary({ call: call(["João Lima", "Carla Dias"], null, status) })).toBe(
      `${START} Chamamos João Lima e Carla Dias, mas a chamada já acabou. ${PHONE}`,
    );
  });

  it("chamada aberta com o prazo vencido e ainda não fechada: sem hora", () => {
    expect(summary({ call: call(["João Lima"], null) })).toBe(`${START} Já chamamos João Lima. ${PHONE}`);
  });

  it("sem telefone no cadastro: diz, em vez de mostrar um traço", () => {
    const freelancer = { candidacyId: "cand-ana", name: "Ana Souza", phone: "  ", stillChosen: true };
    expect(summary({ call: null, freelancer })).toBe(`${START} Não há suplente. Sem telefone no cadastro.`);
  });

  it("caso fechado: não mostra o telefone", () => {
    expect(summary({ call: null }, { status: "SAVED" })).toBe(`${START} Não há suplente.`);
  });
});

describe("fluxo da vaga: a vaga congelada na Fila", () => {
  const FROZEN = ["NOT_STARTED", "START_UNPROVEN"] as const;
  const yesterday = {
    startTime: "2026-11-06T18:00:00-03:00",
    openedAt: brt("2026-11-06T23:00:00").toISOString(),
  };
  const escalatedAt = brt("2026-11-07T10:00:00").toISOString();

  it.each(FROZEN)("%s que subiu: o selo não culpa o freelancer", (reason) => {
    expect(escalatedLabel({ reason, status: "OPEN", escalatedAt }, NOW)).toBe(
      "Sem resposta há mais de 1 dia de atendimento. O pagamento continua parado.",
    );
  });

  it("a contestação de presença segue com o selo de hoje", () => {
    expect(escalatedLabel({ reason: "ATTENDANCE_DISPUTE", status: "OPEN", escalatedAt }, NOW)).toBe(
      "Escalado às 10h: o prazo do freelancer para responder venceu",
    );
  });

  it.each(FROZEN)("%s: conta como Hoje só depois de subir", (reason) => {
    expect(supportCaseDay({ ...yesterday, reason, escalatedAt }, NOW)).toBe("today");
    expect(supportCaseDay({ ...yesterday, reason, escalatedAt: null }, NOW)).toBe("overdue");
    expect(supportCaseDay({ ...yesterday, reason }, NOW)).toBe("overdue");
  });

  it("a contestação de ontem segue em Atrasados", () => {
    expect(supportCaseDay({ ...yesterday, reason: "ATTENDANCE_DISPUTE", escalatedAt }, NOW)).toBe("overdue");
  });

  it.each([...FROZEN, "ATTENDANCE_DISPUTE"] as const)("%s: o aviso ao assumir manda ligar para os dois", (reason) => {
    expect(assumedToast(reason)).toBe(
      "Caso assumido. Ligue para a empresa e para o freelancer e decida em Verificação de serviços.",
    );
  });
});
