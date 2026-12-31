import { describe, expect, it } from "vitest";
import type { NotificationEventView } from "../infrastructure/notification-events-api";
import {
  catalogLooksUnavailable,
  categoryChangedText,
  eventCode,
  eventGroupOf,
  eventName,
  matchesSearch,
  needsAttention,
  normalizeText,
  placementOf,
  refusalBanner,
  rejectionText,
  sortByCatalog,
} from "./notification-events-presentation";

const row = (eventKey: string, over: Partial<NotificationEventView> = {}): NotificationEventView => ({
  eventKey,
  label: eventKey,
  audience: "provider",
  metaEnabled: true,
  updatedAt: null,
  template: { name: "modelo_v1", status: "APPROVED", category: "UTILITY", rejectedReason: null },
  categoryWarning: false,
  last7Days: { sent: 0, delivered: 0, read: 0, failed: 0 },
  ...over,
});

// As 58 chaves da API (NOTIFICATION_EVENT_KEYS).
const KEYS = `W01_VAGA_APROVADA W02_CONFIRMACAO_ULTIMO_AVISO W03_VAGA_PERDIDA W04_VAGA_CANCELADA W05_VESPERA_SERVICO
W06_PRESENCA_CONTESTADA W07_FREELANCER_CANCELOU W08_NINGUEM_CONFIRMOU W09A_PRESENCA_CONFIRMAR W09B_PRESENCA_SEM_INICIO
W09C_PRESENCA_INICIO_LOCALIZACAO W10_PRESENCA_ULTIMO_AVISO W11_CONTRATO_PENDENTE_CONTRATANTE W11_CONTRATO_PENDENTE_FREELANCER
W12_PLANO_VENCENDO W13_SUGESTAO_AUMENTO W14_FATURA_EMITIDA W15_FATURA_VENCIMENTO W16_FATURA_ATRASADA W17_MENSALIDADE_PIX
W18_CONFIRMACAO_DO_DIA W19_SEM_CONFIRMACAO_EMPRESA W20_RESERVA_CHAMADA W22_NOTA_FISCAL_FATURA W23_FATURA_PAGA
W24_NOTA_FISCAL_VAGA W25_NOTA_FISCAL_MENSALIDADE W26_SUPLENTE_PRONTIDAO W27_TROCA_AUTOMATICA_EMPRESA W28_VAGA_APROVADA_EM_CIMA
W29_SUPLENTE_DA_VAGA W30_LIBERADO_DA_VAGA W31_SUPORTE_ASSUMIU W32_CHEGADA_PENDENTE W32B_CHEGADA_PENDENTE_CONFERIR
W33_CONSEQUENCIA_APLICADA W35_PRE_SELECIONADO W36_LISTA_DE_ESPERA W37_OPCOES_PRONTAS W38_CHEGADA_JANELA W40_CHEGADA_LOTE
W40B_CHEGADA_LOTE_CONFERIR W41_APROVAR_SUPLENTE W42_CONVITE_VAGA_PERTO O1_AULA_CONVITE O2_AULA_MARCADA O3_AULA_LEMBRETE_24H
O4_AULA_LEMBRETE_1H O5_AULA_APROVADO O6_AULA_FALTOU O7A_AULA_MUDOU O7B_AULA_CANCELADA O8_AULA_CADASTRO
OC1_OCORRENCIA_ADVERTENCIA OC2_OCORRENCIA_SUSPENSAO OC3_CONTA_BLOQUEADA OC4_CONTA_LIBERADA A01_CODIGO_VERIFICACAO`.split(/\s+/);

/** As 13 que o desenho de 07/12 conta como desligadas na Meta (as 9 aulas, W40B, W41, W42, OC1) mais o W09C. */
const OFF = new Set([
  "O1_AULA_CONVITE", "O2_AULA_MARCADA", "O3_AULA_LEMBRETE_24H", "O4_AULA_LEMBRETE_1H", "O5_AULA_APROVADO",
  "O6_AULA_FALTOU", "O7A_AULA_MUDOU", "O7B_AULA_CANCELADA", "O8_AULA_CADASTRO",
  "W40B_CHEGADA_LOTE_CONFERIR", "W41_APROVAR_SUPLENTE", "W42_CONVITE_VAGA_PERTO", "OC1_OCORRENCIA_ADVERTENCIA",
]);

describe("catálogo de mensagens", () => {
  it("as 58 chaves da API têm grupo e nome; nenhuma cai em Outros sem ser de Outros", () => {
    expect(KEYS).toHaveLength(58);
    for (const key of KEYS) {
      const r = row(key);
      expect(eventName(r)).not.toBe(key);
    }
    const outros = KEYS.filter((k) => eventGroupOf(row(k)) === "outros");
    expect(outros).toEqual(["W11_CONTRATO_PENDENTE_CONTRATANTE", "W11_CONTRATO_PENDENTE_FREELANCER", "A01_CODIGO_VERIFICACAO"]);
  });

  it("fluxo da vaga: o W35B entra na seleção, e o W18 não promete mais \"3 h antes\"", () => {
    const novo = row("W35B_PRE_SELECIONADO_CONFIRMA");
    expect(eventGroupOf(novo)).toBe("selecao");
    expect(eventName(novo)).toBe("Ainda disponível? O sim já confirma (pré-seleção)");
    expect(eventName(row("W18_CONFIRMACAO_DO_DIA"))).toBe("Você vai mesmo? (no dia ou na véspera)");
  });

  it("com o extrato de 07/12 (W09C ligada): 44 na tela principal e 14 em Mais", () => {
    const rows = KEYS.map((k) => row(k, { metaEnabled: !OFF.has(k) }));
    const placements = rows.map((r) => placementOf(r, rows));
    expect(placements.filter((p) => p.zone === "main")).toHaveLength(44);
    expect(placements.filter((p) => p.zone === "more")).toHaveLength(14);
    const trocadas = rows.filter((r) => {
      const p = placementOf(r, rows);
      return p.zone === "more" && p.reason === "trocada";
    });
    expect(trocadas.map((r) => r.eventKey)).toEqual(["W32_CHEGADA_PENDENTE"]);
  });

  it("chave desconhecida cai em Outros e usa o label da API", () => {
    const r = row("Z99_NOVA", { label: "Mensagem nova" });
    expect(eventGroupOf(r)).toBe("outros");
    expect(eventName(r)).toBe("Mensagem nova");
  });

  it("sortByCatalog segue o catálogo e deixa as desconhecidas no fim", () => {
    const sorted = sortByCatalog([row("Z99_NOVA"), row("W01_VAGA_APROVADA"), row("W35_PRE_SELECIONADO")]);
    expect(sorted.map((r) => r.eventKey)).toEqual(["W35_PRE_SELECIONADO", "W01_VAGA_APROVADA", "Z99_NOVA"]);
  });

  it("eventCode", () => {
    expect(eventCode("W32B_CHEGADA_PENDENTE_CONFERIR")).toBe("W32B");
  });
});

describe("placementOf", () => {
  it("W32 vai para Mais só com o W32B ligado", () => {
    const w32 = row("W32_CHEGADA_PENDENTE");
    expect(placementOf(w32, [w32, row("W32B_CHEGADA_PENDENTE_CONFERIR")])).toEqual({ zone: "more", reason: "trocada" });
    expect(placementOf(w32, [w32, row("W32B_CHEGADA_PENDENTE_CONFERIR", { metaEnabled: false })])).toEqual({ zone: "main" });
  });
  it("desligada vai para Mais", () => {
    const r = row("W01_VAGA_APROVADA", { metaEnabled: false });
    expect(placementOf(r, [r])).toEqual({ zone: "more", reason: "desligada" });
  });
});

describe("needsAttention", () => {
  const t = (status: NotificationEventView["template"]["status"]) => ({ name: "x", status, category: null, rejectedReason: null });
  it.each([["REJECTED"], ["PAUSED"], ["DISABLED"]] as const)("%s precisa", (s) => {
    expect(needsAttention(row("W01_VAGA_APROVADA", { metaEnabled: false, template: t(s) }))).toBe(true);
  });
  it("categoria trocada precisa", () => {
    expect(needsAttention(row("W01_VAGA_APROVADA", { categoryWarning: true }))).toBe(true);
  });
  it("ligada sem modelo aprovado precisa; desligada ainda não enviada, não", () => {
    expect(needsAttention(row("W01_VAGA_APROVADA", { template: t("PENDING") }))).toBe(true);
    expect(needsAttention(row("W01_VAGA_APROVADA", { metaEnabled: false, template: t("MISSING") }))).toBe(false);
    expect(needsAttention(row("W01_VAGA_APROVADA"))).toBe(false);
  });
});

describe("busca", () => {
  it("normalizeText tira acento e caixa", () => {
    expect(normalizeText("  Último Aviso ")).toBe("ultimo aviso");
  });
  it("acha pelo nome do grupo também", () => {
    expect(matchesSearch(row("W15_FATURA_VENCIMENTO"), "nota fiscal")).toBe(true);
    expect(matchesSearch(row("W01_VAGA_APROVADA"), "nota fiscal")).toBe(false);
  });
});

describe("faixas", () => {
  const f = (sent: number, failed: number) => row("W01_VAGA_APROVADA", { last7Days: { sent, delivered: 0, read: 0, failed } });
  it("recusas acima de 30% das tentativas (saíram + recusadas)", () => {
    const b = refusalBanner([f(1646, 1244)]);
    expect(b).toMatchObject({ show: true, attempts: 2890, failed: 1244, pct: 43 });
  });
  it("30% exato, poucas tentativas ou nenhuma recusa: sem faixa", () => {
    expect(refusalBanner([f(70, 30)]).show).toBe(false);
    expect(refusalBanner([f(0, 3)]).show).toBe(false);
    expect(refusalBanner([f(100, 0)]).show).toBe(false);
  });
  it("catalogLooksUnavailable: todas Ainda não enviado", () => {
    const m = (status: NotificationEventView["template"]["status"]) =>
      row("W01_VAGA_APROVADA", { template: { name: "x", status, category: null, rejectedReason: null } });
    expect(catalogLooksUnavailable([m("MISSING"), m("MISSING")])).toBe(true);
    expect(catalogLooksUnavailable([m("MISSING"), m("APPROVED")])).toBe(false);
    expect(catalogLooksUnavailable([])).toBe(false);
  });
});

describe("textos da linha", () => {
  it("rejectionText traduz o código conhecido e mantém o original", () => {
    expect(rejectionText("INVALID_FORMAT")).toBe("A Meta recusou: formato inválido (INVALID_FORMAT).");
    expect(rejectionText("OUTRO")).toBe("A Meta recusou: OUTRO.");
  });
  it("categoryChangedText", () => {
    expect(categoryChangedText("MARKETING")).toBe("A Meta passou este modelo para Marketing: cada mensagem custa mais.");
  });
});
