import { describe, expect, it } from "vitest";
import {
  actionLabel,
  assumedToast,
  prestartKeepCopy,
  prestartNoReplyView,
  reasonLabel,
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
    expect(reasonLabel(item, "16h30")).toBe("Não respondeu à confirmação do dia");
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
