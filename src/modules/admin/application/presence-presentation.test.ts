import { describe, expect, it } from "vitest";

import type { PresenceStage } from "../infrastructure/vacancy-ops-api";
import { presenceBadge } from "./presence-presentation";
import { opsCom, presencaCom } from "./vacancy-ops.test-fixtures";

const presenca = (stage: PresenceStage, label: string) => opsCom({ presence: presencaCom(stage, label) });

describe("selo do sub-estado da presença (R7)", () => {
  it("sem o bloco operacional, com ops nulo ou sem serviço: nenhum selo (tela de hoje)", () => {
    expect(presenceBadge(undefined)).toBeNull();
    expect(presenceBadge(null)).toBeNull();
    expect(presenceBadge(opsCom())).toBeNull();
  });

  it("usa o texto pronto da API e põe ícone em todo estado (nunca só cor)", () => {
    const casos: Array<[PresenceStage, string, string]> = [
      ["AWAITING_START", "Aguardando início", "○"],
      ["STARTED", "Iniciado pelo freelancer, 18h02", "▶"],
      ["STARTED", "Iniciado automaticamente, 18h15", "▶"],
      ["SHIFT_ENDED_AWAITING_CONTRACTOR", "Turno acabou · falta a empresa confirmar", "⚠"],
      ["IN_SUPPORT_REVIEW", "Em verificação pelo suporte", "⚠"],
      ["NO_SHOW_CONFIRMED", "Falta confirmada", "✕"],
      ["ATTENDED", "Concluída · compareceu", "✓"],
    ];
    for (const [stage, label, icon] of casos) {
      const badge = presenceBadge(presenca(stage, label));
      expect(badge).toMatchObject({ stage, text: label, icon });
    }
  });

  it("disputa e falta em tom de perigo; em andamento em tom próprio", () => {
    expect(presenceBadge(presenca("IN_SUPPORT_REVIEW", "x"))?.tone).toBe("danger");
    expect(presenceBadge(presenca("NO_SHOW_CONFIRMED", "x"))?.tone).toBe("danger");
    expect(presenceBadge(presenca("STARTED", "x"))?.tone).toBe("progress");
    expect(presenceBadge(presenca("ATTENDED", "x"))?.tone).toBe("done");
  });

  it("texto vazio cai no selo curto; sem nenhum texto, sem selo", () => {
    const ops = opsCom({
      presence: { stage: "STARTED", label: " ", shortLabel: "Em andamento", startedBy: null, startedAt: null, shiftEndedAt: null },
    });
    expect(presenceBadge(ops)?.text).toBe("Em andamento");
    const vazio = opsCom({
      presence: { stage: "STARTED", label: "", shortLabel: "", startedBy: null, startedAt: null, shiftEndedAt: null },
    });
    expect(presenceBadge(vazio)).toBeNull();
  });
});
