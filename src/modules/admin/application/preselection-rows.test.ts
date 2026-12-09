import { describe, expect, it } from "vitest";

import { montarPreSelecao, QUANDO_A_LISTA_ACABA } from "./preselection-rows";
import { statusDoLugarVazio, statusSemTitular } from "./who-works-chips";

const iso = (hhmm: string) => new Date(`2026-12-09T${hhmm}:00-03:00`).toISOString();

const pessoa = (id: string, position: number, over: Record<string, unknown> = {}) => ({
  candidacyId: id,
  position,
  batch: 1,
  name: `Pessoa ${id}`,
  rankReason: "SCORE",
  workedHereCount: 0,
  situation: "AVAILABLE",
  reservePosition: null,
  waitlistPosition: null,
  answer: "AVAILABLE",
  askedAt: iso("10:00"),
  answerDeadlineAt: iso("11:00"),
  answeredAt: null,
  answeredVia: null,
  ...over,
});

const rodada = (people: unknown[]) =>
  ({ round: { id: "r1", stage: "em_selecao", phase: "ASKING" }, people }) as never;

const reservas = (over: Record<string, unknown> = {}) =>
  ({
    enabled: true,
    max: 2,
    holdUntil: iso("16:00"),
    principal: null,
    chosen: [],
    candidates: [],
    reserves: [],
    eligible: [],
    openCall: null,
    history: { calls: [], principalChanges: [], reserveChanges: [] },
    ...over,
  }) as never;

describe("montarPreSelecao", () => {
  it("com rodada: ordem da posição, 'posição N de M' e a situação viva dos suplentes vence a foto", () => {
    const r = montarPreSelecao({
      rodada: rodada([pessoa("c", 3), pessoa("a", 1), pessoa("b", 2, { situation: "NOT_AVAILABLE", answer: "NOT_AVAILABLE" })]),
      reservas: reservas({
        principal: { candidacyId: "a", name: "Pessoa a" },
        chosen: [{ reserveId: "r1", candidacyId: "c", name: "Pessoa c", position: 1, status: "HELD", designatedBy: "CONTRACTOR" }],
      }),
      candidacies: undefined,
    });
    expect(r.modo).toBe("rodada");
    expect(r.linhas.map((l) => [l.posicao, l.total, l.situacao])).toEqual([
      [1, 3, "Titular (vai trabalhar)"],
      [2, 3, "Disse não"],
      [3, 3, "Suplente 1 · próximo a ser chamado"],
    ]);
  });

  it("chamado agora: mostra até que horas; sem chamada o primeiro HELD é o próximo", () => {
    const r = montarPreSelecao({
      rodada: rodada([pessoa("a", 1), pessoa("b", 2)]),
      reservas: reservas({
        chosen: [
          { reserveId: "r1", candidacyId: "a", name: "A", position: 1, status: "OFFERED", designatedBy: "CONTRACTOR" },
          { reserveId: "r2", candidacyId: "b", name: "B", position: 2, status: "HELD", designatedBy: "CONTRACTOR" },
        ],
        openCall: { callId: "c1", offeredTo: { candidacyId: "a", name: "A", position: 1, expiresAt: iso("15:15") } },
      }),
      candidacies: undefined,
    });
    expect(r.linhas[0].situacao).toBe("Chamado, aguardando resposta até 15h15");
    // Com chamada aberta ninguém é "o próximo": não prometemos a ordem da próxima chamada.
    expect(r.linhas[1].situacao).toBe("Suplente 2");
  });

  it("saídas gravadas: pegou outra vaga, não pôde, não respondeu, saiu da fila", () => {
    const saida = (candidacyId: string, status: string, releaseReason: string | null) => ({
      reserveId: `r-${candidacyId}`,
      candidacyId,
      name: candidacyId,
      position: 1,
      status,
      callId: null,
      designatedBy: "CONTRACTOR",
      designatedByLabel: null,
      designatedAt: iso("09:00"),
      releaseReason,
      releasedBy: null,
      releasedByLabel: null,
      releasedAt: iso("10:30"),
    });
    const r = montarPreSelecao({
      rodada: rodada([pessoa("a", 1), pessoa("b", 2), pessoa("c", 3), pessoa("d", 4)]),
      reservas: reservas({
        history: {
          calls: [],
          principalChanges: [],
          reserveChanges: [
            saida("a", "RELEASED", "ACCEPTED_ELSEWHERE"),
            saida("b", "DECLINED", null),
            saida("c", "EXPIRED", null),
            saida("d", "RELEASED", "LEFT_QUEUE"),
          ],
        },
      }),
      candidacies: undefined,
    });
    expect(r.linhas.map((l) => l.situacao)).toEqual([
      "Pegou outra vaga no mesmo horário",
      "Disse não quando foi chamado",
      "Não respondeu quando foi chamado",
      "Saiu da fila",
    ]);
  });

  it("distância vem das candidaturas e a nota da rodada é rotulada como nota de ordenação", () => {
    const r = montarPreSelecao({
      rodada: rodada([pessoa("a", 1, { rankScore: 4.5, situation: "ASKED", answer: null })]),
      reservas: undefined,
      candidacies: [{ id: "a", provider: { distanceInKm: 3.2, distanceApprox: false, averageRating: 4.8 } }] as never,
    });
    expect(r.linhas[0].detalhes).toEqual(["3,2 km da vaga", "média 4,8 de 5", "nota de ordenação 4,5"]);
    expect(r.linhas[0].situacao).toBe("Perguntado, aguardando resposta");
  });

  it("sem rodada: a fila do /reserves (candidates), a primeira marcada, com 'posição N de M'", () => {
    const r = montarPreSelecao({
      rodada: undefined,
      reservas: reservas({
        candidates: [
          { candidacyId: "x", name: "X", averageRating: 4.5, city: "Campinas", matchScore: 88 },
          { candidacyId: "y", name: "Y" },
        ],
      }),
      candidacies: undefined,
    });
    expect(r.modo).toBe("fila");
    expect(r.linhas.map((l) => [l.posicao, l.total, l.situacao])).toEqual([
      [1, 2, "Primeiro da fila"],
      [2, 2, "Na fila"],
    ]);
    expect(r.linhas[0].detalhes).toEqual(["média 4,5 de 5", "88% compatível com a vaga", "Campinas"]);
  });

  it("rodada nula (round: null) também cai na fila", () => {
    const r = montarPreSelecao({
      rodada: { round: null, people: [] } as never,
      reservas: reservas({ candidates: [{ candidacyId: "x", name: "X" }] }),
      candidacies: undefined,
    });
    expect(r.modo).toBe("fila");
    expect(r.linhas).toHaveLength(1);
  });

  it("o texto do fim da lista não promete convite automático", () => {
    expect(QUANDO_A_LISTA_ACABA).toContain("não convida gente de fora sozinho");
    expect(QUANDO_A_LISTA_ACABA).toContain("alerta de lista curta");
  });
});

describe("statusDoLugarVazio", () => {
  const now = new Date(iso("14:00"));
  it("chamada aberta no lugar do suplente: diz que há uma chamada, sem dizer que ela preenche o lugar", () => {
    const view = reservas({
      openCall: { callId: "c", offeredTo: { candidacyId: "a", name: "Fulano Silva", position: 1, expiresAt: iso("14:15") } },
    });
    expect(statusDoLugarVazio({ view, now })).toBe("Há uma chamada aberta: Fulano (suplente 1) tem até 14h15 para aceitar.");
  });
  it("ninguém na fila: avisa o suporte (regra), sem prometer convite de fora", () => {
    expect(statusDoLugarVazio({ view: reservas(), now })).toMatch(/Ninguém na fila.*não convida gente de fora sozinho.*alerta de lista curta/);
  });
  it("suplentes desligados e prazo acabado", () => {
    expect(statusDoLugarVazio({ view: reservas({ enabled: false }), now })).toMatch(/desligados/);
    expect(statusDoLugarVazio({ view: reservas({ holdUntil: iso("13:00") }), now })).toMatch(/O prazo dos suplentes acabou às 13h:/);
  });
  it("com candidatos: completa sozinho só se a API diz autoFill", () => {
    const candidates = [{ candidacyId: "x", name: "X" }, { candidacyId: "y", name: "Y" }];
    expect(statusDoLugarVazio({ view: reservas({ candidates, autoFill: true }), now })).toMatch(/2 candidatos na fila\. Depois do pagamento o sistema completa a lista sozinho/);
    expect(statusDoLugarVazio({ view: reservas({ candidates, canChoose: true }), now })).toMatch(/Mudar suplentes no lugar da empresa/);
  });
});

describe("statusSemTitular", () => {
  it("chamada aberta: 'Chamando Fulano até HH'; sem chamada, ninguém chama sozinho", () => {
    const aberta = reservas({
      principal: null,
      openCall: { callId: "c", offeredTo: { candidacyId: "a", name: "Fulano Silva", position: 1, expiresAt: iso("14:15") } },
    });
    expect(statusSemTitular({ view: aberta })).toMatch(/^Chamando Fulano \(suplente 1\) para ser o titular, até 14h15/);
    const comSuplente = reservas({
      principal: null,
      chosen: [{ reserveId: "r1", candidacyId: "b", name: "B", position: 1, status: "HELD", designatedBy: "CONTRACTOR" }],
    });
    expect(statusSemTitular({ view: comSuplente })).toMatch(/Ninguém chama o suplente sozinho.*Chamar suplente/);
    expect(statusSemTitular({ view: reservas({ principal: null }) })).toMatch(/Sem suplente para chamar.*não convida gente de fora/);
  });
  it("não usa frases de suplente (completar a lista, Mudar suplentes)", () => {
    const view = reservas({ principal: null, autoFill: true, canChoose: true, candidates: [{ candidacyId: "x", name: "X" }] });
    expect(statusSemTitular({ view })).not.toMatch(/completa a lista|Mudar suplentes/);
  });
});

describe("fila sem rodada: média só uma vez", () => {
  it("com a média nas candidaturas e no cartão da fila, aparece uma vez", () => {
    const r = montarPreSelecao({
      rodada: undefined,
      reservas: reservas({ candidates: [{ candidacyId: "x", name: "X", averageRating: 4.5, city: "Campinas" }] }),
      candidacies: [{ id: "x", provider: { distanceInKm: 1.5, distanceApprox: false, averageRating: 4.5 } }] as never,
    });
    expect(r.linhas[0].detalhes).toEqual(["1,5 km da vaga", "média 4,5 de 5", "Campinas"]);
  });
  it("rodada existente sem ninguém perguntado continua sendo 'rodada' (não vira fila)", () => {
    const r = montarPreSelecao({
      rodada: rodada([]),
      reservas: reservas({ candidates: [{ candidacyId: "x", name: "X" }] }),
      candidacies: undefined,
    });
    expect(r.modo).toBe("rodada");
    expect(r.linhas).toHaveLength(0);
  });
});
