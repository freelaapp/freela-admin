import { AxiosError } from "axios";
import { describe, expect, it } from "vitest";
import {
  canKeepOccurrence,
  canRegisterConversation,
  conversationLabel,
  conversationOverdueLabel,
  dayLabel,
  deadlineLabel,
  isPenaltyLadderDisabled,
  keepOccurrenceTexts,
  liftReasonHint,
  originLabel,
  reasonLabel,
  returnLabel,
  stateLabel,
} from "./suspensions-presentation";
import { suspensionItem } from "./suspensions.test-fixtures";

function apiError(status: number, code: string) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: {} as never,
    data: { error: { code, message: "x" } },
  });
}

describe("Suspensões — textos (fatia G, designer §5.5)", () => {
  it("chave desligada = 404 FEATURE_DISABLED", () => {
    expect(isPenaltyLadderDisabled(apiError(404, "FEATURE_DISABLED"))).toBe(true);
    expect(isPenaltyLadderDisabled(apiError(500, "INTERNAL_SERVER_ERROR"))).toBe(false);
  });

  it("datas em Brasília", () => {
    expect(dayLabel("2026-11-14T03:00:00.000Z")).toBe("sáb 14/11");
    expect(deadlineLabel("2026-11-10T21:00:00.000Z")).toBe("ter 10/11 às 18h");
  });

  it("colunas: motivo, volta, conversa, origem e situação", () => {
    const item = suspensionItem();
    expect(reasonLabel(item)).toBe("Falta sem aviso");
    expect(returnLabel(item)).toBe("sáb 14/11, depois da conversa");
    expect(returnLabel({ endsAt: null, requiresConversation: true })).toBe("Depois da conversa");
    expect(returnLabel({ endsAt: item.endsAt, requiresConversation: false })).toBe("sáb 14/11");
    expect(conversationLabel(item)).toBe("Pendente");
    expect(conversationLabel({ requiresConversation: true, conversationAt: "2026-11-10T15:00:00.000Z" })).toBe(
      "Feita em 10/11",
    );
    expect(conversationLabel({ requiresConversation: false, conversationAt: null })).toBe("—");
    expect(originLabel(item)).toBe("Garçom, sáb 07/11 · pode contestar até ter 10/11 às 18h");
    expect(stateLabel(item)).toBe("Sem poder se candidatar");
    expect(
      originLabel(
        suspensionItem({ source: null, vacancy: null, reasonKey: "MANUAL", manualReason: "Briga na loja" }),
      ),
    ).toBe("Suporte: Briga na loja");
  });

  it("ações: conversa só quando pendente; manter com a ocorrência aberta (contestada ou não)", () => {
    expect(canRegisterConversation(suspensionItem())).toBe(true);
    expect(canRegisterConversation(suspensionItem({ conversationAt: "2026-11-10T15:00:00.000Z" }))).toBe(false);
    const source = suspensionItem().source!;
    // Não contestada (pedido do suporte, 08/12): com o prazo aberto ou já vencido.
    expect(canKeepOccurrence(suspensionItem())).toBe(true);
    expect(
      canKeepOccurrence(suspensionItem({ source: { ...source, contest: { status: "CLOSED", until: source.contest.until } } })),
    ).toBe(true);
    const contested = suspensionItem({
      source: { ...source, status: "CONTESTED", contest: { status: "SENT", until: null } },
    });
    expect(canKeepOccurrence(contested)).toBe(true);
    expect(canKeepOccurrence({ ...contested, state: "LIFTED" })).toBe(false);
    expect(canKeepOccurrence(suspensionItem({ state: "ENDED" }))).toBe(false);
    // Já decidida: mantida ou anulada.
    expect(canKeepOccurrence(suspensionItem({ source: { ...source, status: "RESOLVED" } }))).toBe(false);
    expect(canKeepOccurrence(suspensionItem({ source: { ...source, status: "ANNULLED" } }))).toBe(false);
    // Suspensão manual, sem ocorrência.
    expect(canKeepOccurrence(suspensionItem({ source: null, vacancy: null, reasonKey: "MANUAL" }))).toBe(false);
  });

  it("diálogo \"Manter a ocorrência\": texto, aviso do prazo e toast conforme a contestação", () => {
    const source = suspensionItem().source!;
    const contested = keepOccurrenceTexts(
      suspensionItem({ source: { ...source, status: "CONTESTED", contest: { status: "SENT", until: null } } }),
    );
    expect(contested).toEqual({
      hint: "A suspensão continua e o freelancer recebe \"Mantivemos a ocorrência\".",
      deadlineWarning: null,
      successToast: "Ocorrência mantida. O freelancer foi avisado.",
    });

    // Não contestada, prazo aberto (até ter 10/11 às 18h, Brasília): avisa que ele perde o prazo.
    const open = keepOccurrenceTexts(suspensionItem());
    expect(open.hint).toBe("A suspensão continua. Ele não contestou, então não recebe aviso.");
    expect(open.deadlineWarning).toBe(
      "Ele ainda pode contestar até ter 10/11 às 18h. Se manter agora, ele perde esse prazo.",
    );
    expect(open.successToast).toBe("Ocorrência mantida.");

    // Não contestada, prazo encerrado: sem aviso de prazo.
    const closed = keepOccurrenceTexts(
      suspensionItem({ source: { ...source, contest: { status: "CLOSED", until: source.contest.until } } }),
    );
    expect(closed.deadlineWarning).toBeNull();
    expect(closed.successToast).toBe("Ocorrência mantida.");

    // Ocorrência antiga sem prazo: ainda pode contestar, o aviso sai sem data.
    const noDeadline = keepOccurrenceTexts(
      suspensionItem({ source: { ...source, contest: { status: "OPEN", until: null } } }),
    );
    expect(noDeadline.deadlineWarning).toBe(
      "Ele ainda pode contestar (esta ocorrência não tem prazo). Se manter agora, ele perde essa chance.",
    );
  });

  it("\"Conversa atrasada\": só quando a API diz (a regra mora lá)", () => {
    expect(conversationOverdueLabel(suspensionItem({ conversationOverdue: true }))).toBe("Conversa atrasada");
    expect(conversationOverdueLabel(suspensionItem({ conversationOverdue: false }))).toBeNull();
    // API antiga, sem o campo: sem etiqueta.
    expect(conversationOverdueLabel(suspensionItem())).toBeNull();
  });

  it("o diálogo diz o que cada motivo faz", () => {
    expect(liftReasonHint("CONTEST_ACCEPTED", true)).toMatch(/ocorrência é anulada/);
    expect(liftReasonHint("SYSTEM_ERROR", true)).toMatch(/Só a suspensão sai/);
    expect(liftReasonHint("OTHER", true)).toMatch(/Escreva o motivo/);
  });
});
