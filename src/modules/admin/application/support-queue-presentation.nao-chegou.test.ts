import { describe, expect, it } from "vitest";

import {
  actionLabel,
  dayHourLabel,
  escalatedLabel,
  isOpenNotArrivedReview,
  reasonLabel,
  statusLabel,
  supportCaseDay,
} from "./support-queue-presentation";
import {
  brt,
  notArrivedCaseItem,
  notArrivedReview,
  supportCaseItem,
} from "./support-queue.test-fixtures";

/**
 * Lote de 01/12, item 4: o motivo novo `NOT_ARRIVED_REVIEW` na Fila do suporte (selo, ação, estado
 * do caso fechado, selo de escalado, dia do caso). Os outros motivos ficam iguais.
 */

const NOW = brt("2026-11-08T19:00:00");

describe("motivo NOT_ARRIVED_REVIEW", () => {
  it("selo e ação sugerida", () => {
    expect(reasonLabel(notArrivedCaseItem(), "16h30")).toBe("Não chegou · conferir a falta");
    expect(actionLabel("NOT_ARRIVED_REVIEW")).toBe(
      "Ligar para o freelancer e para a empresa; decidir: falta confirmada ou não foi falta",
    );
    expect(isOpenNotArrivedReview(notArrivedCaseItem())).toBe(true);
    expect(isOpenNotArrivedReview(notArrivedCaseItem({ status: "SAVED" }))).toBe(false);
    expect(isOpenNotArrivedReview(supportCaseItem())).toBe(false);
  });

  it("fechado: 'Falta confirmada' / 'Não foi falta' (a API fecha com SAVED + SYSTEM_RESOLVED também na decisão do suporte)", () => {
    const closed = {
      status: "SAVED" as const,
      closeReason: "SYSTEM_RESOLVED",
      closedBy: { kind: "ADMIN" as const, adminId: "adm-2", name: "Júlia" },
    };
    expect(
      statusLabel(
        notArrivedCaseItem({ ...closed, notArrivedReview: notArrivedReview({ state: "CONFIRMED", canDecide: false }) }),
        "adm-1",
      ),
    ).toBe("Falta confirmada");
    expect(
      statusLabel(
        notArrivedCaseItem({ ...closed, notArrivedReview: notArrivedReview({ state: "DISMISSED", canDecide: false }) }),
        "adm-1",
      ),
    ).toBe("Não foi falta");
    // Sem o bloco: pela nota de fechamento da API.
    expect(
      statusLabel(
        notArrivedCaseItem({
          ...closed,
          closedBy: { kind: "SYSTEM", adminId: null, name: null },
          closeNote: "Não foi falta: o freelancer iniciou o serviço depois do aviso da empresa",
          notArrivedReview: null,
        }),
        "adm-1",
      ),
    ).toBe("Não foi falta");
    expect(
      statusLabel(
        notArrivedCaseItem({ ...closed, closeNote: "Falta confirmada pelo suporte: ligou", notArrivedReview: null }),
        "adm-1",
      ),
    ).toBe("Falta confirmada");
  });

  it("outros motivos fechados ficam como hoje", () => {
    expect(statusLabel(supportCaseItem({ status: "SAVED", closeReason: "SYSTEM_RESOLVED" }), "adm-1")).toBe(
      "O sistema resolveu",
    );
    expect(statusLabel(supportCaseItem({ status: "SAVED", closeReason: "SUPPORT_FOUND" }), "adm-1")).toBe(
      "Vaga salva",
    );
  });

  it("selo de escalado: o texto do prazo do suporte, nunca o do freelancer", () => {
    const escalatedAt = brt("2026-11-08T18:20:00").toISOString();
    const item = notArrivedCaseItem({
      // O `escalatedAt` do topo vem com a chave da disputa ligada; o bloco tem o mesmo instante.
      escalatedAt,
      notArrivedReview: notArrivedReview({ escalatedAt, escalationDueAt: null }),
    });
    expect(escalatedLabel(item, NOW)).toBe(
      "Subiu na fila hoje às 18h20: ninguém decidiu em 24 h (o prazo “Prazo do suporte para conferir um Não chegou”, em Configurações). O time foi avisado.",
    );
    // Só o campo do topo (sem bloco): o prazo sem as horas.
    expect(escalatedLabel(notArrivedCaseItem({ escalatedAt, notArrivedReview: null }), NOW)).toBe(
      "Subiu na fila hoje às 18h20: ninguém decidiu no prazo (em Configurações). O time foi avisado.",
    );
    // Ainda no prazo, decidido ou fechado: nada.
    expect(escalatedLabel(notArrivedCaseItem(), NOW)).toBeNull();
    expect(
      escalatedLabel(
        notArrivedCaseItem({ escalatedAt, notArrivedReview: notArrivedReview({ escalatedAt, state: "CONFIRMED" }) }),
        NOW,
      ),
    ).toBeNull();
    expect(escalatedLabel(notArrivedCaseItem({ escalatedAt, status: "SAVED" }), NOW)).toBeNull();
  });

  it("selo de escalado da contestação de presença fica como hoje", () => {
    expect(
      escalatedLabel(
        supportCaseItem({ reason: "ATTENDANCE_DISPUTE", escalatedAt: brt("2026-11-07T13:40:00").toISOString() }),
      ),
    ).toBe("Escalado às 13h40: o prazo do freelancer para responder venceu");
  });

  it("dia do caso: o 'Não chegou' a conferir é sempre de hoje (decisão pendente agora)", () => {
    // Vaga de sáb 07/11; hoje é dom 08/11: o caso continua em "Hoje", não em "Atrasados".
    expect(supportCaseDay(notArrivedCaseItem(), NOW)).toBe("today");
    // Os outros motivos seguem o dia da vaga.
    expect(supportCaseDay(supportCaseItem(), NOW)).toBe("overdue");
  });

  it("dia e hora por extenso (Brasília)", () => {
    const now = brt("2026-11-08T10:00:00");
    expect(dayHourLabel(brt("2026-11-08T08:05:00"), now)).toBe("hoje às 8h05");
    expect(dayHourLabel(brt("2026-11-07T18:00:00"), now)).toBe("ontem às 18h");
    expect(dayHourLabel(brt("2026-11-09T18:20:00"), now)).toBe("amanhã às 18h20");
    expect(dayHourLabel(brt("2026-11-05T18:20:00"), now)).toBe("qui 05/11 às 18h20");
  });
});
