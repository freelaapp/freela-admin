import { describe, expect, it } from "vitest";

import type { VacancyOperations } from "../infrastructure/vacancy-ops-api";
import { opsCom, presencaCom } from "./vacancy-ops.test-fixtures";
import {
  agoraFrase,
  avisosDoSuporte,
  casaDaVaga,
  distanciaFalada,
  numerosDoFreelancer,
  pagamentoFalhou,
  passoChegada,
  passoCompareceu,
  passoConfirmou,
  passoInicio,
  tempoFalado,
  type OpsContext,
} from "./vacancy-operations-presentation";

/** Brasília = UTC−3. Turno de sáb 29/11, 18h às 23h. */
const brt = (hhmm: string, dia = "29") => new Date(`2026-11-${dia}T${hhmm}:00-03:00`);
const iso = (hhmm: string, dia = "29") => brt(hhmm, dia).toISOString();

function ctx(over: Partial<OpsContext> = {}): OpsContext {
  return {
    now: brt("15:50"),
    shift: { startTime: iso("18:00"), endTime: iso("23:00") },
    nome: "Ana Souza",
    ops: opsCom(),
    operations: null,
    confirmedAt: null,
    paymentStatus: "PAID",
    reviewHref: "/verificacao-servicos?job=job-1",
    ...over,
  };
}

function detalhe(over: Partial<VacancyOperations> = {}): VacancyOperations {
  return {
    ...opsCom(),
    vacancyId: "vac-1",
    jobId: "job-1",
    shift: { startTime: iso("18:00"), endTime: iso("23:00"), relation: "DURING" },
    principal: null,
    contractor: { name: "Coco Bambu", contactPhone: null },
    arrivalSignal: null,
    start: null,
    attendanceDetail: null,
    reserves: [],
    ...over,
  };
}

describe("formatos", () => {
  it("tempo falado e distância", () => {
    expect(tempoFalado(12 * 60_000)).toBe("12 min");
    expect(tempoFalado(130 * 60_000)).toBe("2h10");
    expect(tempoFalado(180 * 60_000)).toBe("3h");
    expect(tempoFalado(3 * 24 * 3600_000)).toBe("3 dias");
    expect(distanciaFalada(80)).toBe("80 m");
    expect(distanciaFalada(2300)).toBe("2,3 km");
  });

  it("números e distância de casa do cartão", () => {
    expect(numerosDoFreelancer({ averageRating: 4.8, totalRatings: 23, reputationScore: 92, tierLabel: "Ouro" })).toBe(
      "★ 4,8 (23) · Score 92 · Ouro",
    );
    expect(numerosDoFreelancer({ averageRating: null, totalRatings: 0, reputationScore: null, tierLabel: "Bronze" })).toBe(
      "Sem avaliações ainda · Bronze",
    );
    expect(casaDaVaga({ distanceInKm: 4.2, distanceApprox: false })).toBe("Casa a 4,2 km da vaga");
    expect(casaDaVaga({ distanceInKm: 4.2, distanceApprox: true })).toBe("Casa a ~4,2 km da vaga (aprox.)");
    expect(casaDaVaga({ distanceInKm: null, distanceApprox: false })).toBe("Distância de casa indisponível");
  });
});

describe("os 5 passos do Titular (telas.md a.6)", () => {
  it("1. confirmou × ainda não", () => {
    expect(passoConfirmou(iso("14:10"), brt("15:50")).text).toBe("Confirmou às 14h10");
    expect(passoConfirmou(iso("14:10", "28"), brt("15:50")).text).toBe("Confirmou em 28/11, às 14h10");
    expect(passoConfirmou(null, brt("15:50"))).toMatchObject({ icon: "○", text: "Ainda não confirmou" });
  });

  it("3. chegou: não chegou vence; sinal dentro; marcado pela empresa; sem sinal", () => {
    const naoChegou = opsCom({
      arrivalCheck: { askedAt: iso("18:15"), answer: "NOT_ARRIVED", answeredAt: iso("18:17"), outcome: null, autoStartedAt: null, autoStartUndoneAt: null },
    });
    expect(passoChegada(ctx({ now: brt("18:30"), ops: naoChegou })).text).toBe(
      "O contratante disse que não chegou, às 18h17",
    );
    const sinal = detalhe({ arrivalSignal: { text: "Chegou às 17h52, a 80 m (app)", status: "INSIDE", capturedAt: iso("17:52") } });
    expect(passoChegada(ctx({ operations: sinal }))).toMatchObject({ icon: "✓", text: "Chegou às 17h52, a 80 m (app)" });
    const marcou = opsCom({
      arrivalCheck: { askedAt: iso("18:15"), answer: "ARRIVED", answeredAt: iso("18:16"), outcome: "STARTED", autoStartedAt: null, autoStartUndoneAt: null },
    });
    expect(passoChegada(ctx({ now: brt("18:30"), ops: marcou })).text).toBe("O contratante marcou que chegou, às 18h16");
    expect(passoChegada(ctx())).toMatchObject({ icon: "○", text: "Sem sinal de chegada" });
  });

  it("4. iniciou: antes, atrasado, pelo app dentro e fora, sem local, empresa, sistema, desfeito", () => {
    expect(passoInicio(ctx()).text).toBe("Começa em 2h10 (18h)");
    expect(passoInicio(ctx({ now: brt("18:12") })).text).toBe("Ainda não iniciou · o turno começou há 12 min");
    const start = (by: "PROVIDER" | "CONTRACTOR" | "SYSTEM_GEO", loc: string | null, d: number | null) =>
      detalhe({ start: { startedAt: iso("18:02"), startedBy: by, locationStatus: loc, distanceMeters: d, autoStart: null } });
    expect(passoInicio(ctx({ now: brt("19:00"), operations: start("PROVIDER", "INSIDE", 80) })).text).toBe(
      "Iniciou às 18h02, pelo app, a 80 m do local",
    );
    expect(passoInicio(ctx({ now: brt("19:00"), operations: start("PROVIDER", "OUTSIDE", 2300) }))).toMatchObject({
      icon: "⚠",
      text: "Iniciou às 18h02, pelo app, a 2,3 km do local",
    });
    expect(passoInicio(ctx({ now: brt("19:00"), operations: start("PROVIDER", null, null) })).text).toBe(
      "Iniciou às 18h02, sem localização",
    );
    expect(passoInicio(ctx({ now: brt("19:00"), operations: start("CONTRACTOR", null, null) })).text).toBe(
      "Iniciado pelo contratante às 18h02",
    );
    const sistema = detalhe({
      arrivalSignal: { text: "Chegou às 17h52, a 80 m (app)", status: "INSIDE", capturedAt: iso("17:52") },
      start: { startedAt: iso("18:15"), startedBy: "SYSTEM_GEO", locationStatus: null, distanceMeters: null, autoStart: { at: iso("18:15"), distanceMeters: 80, undoneAt: null, undoneByUserId: null } },
    });
    expect(passoInicio(ctx({ now: brt("19:00"), operations: sistema })).text).toBe(
      "Iniciado automaticamente pela localização às 18h15 (o app marcou a chegada às 17h52)",
    );
    const desfeito = detalhe({
      start: { startedAt: null, startedBy: null, locationStatus: null, distanceMeters: null, autoStart: { at: iso("18:15"), distanceMeters: 80, undoneAt: iso("18:40"), undoneByUserId: "u1" } },
    });
    expect(passoInicio(ctx({ now: brt("19:00"), operations: desfeito })).text).toBe(
      "Início automático desfeito: o contratante disse às 18h40 que Ana não estava lá",
    );
  });

  it("4. sem o detalhe (/operations): só o horário da lista, sem dizer como", () => {
    const ops = opsCom({ presence: presencaCom("STARTED", "Iniciado pelo freelancer, 18h02", { startedBy: "PROVIDER", startedAt: iso("18:02") }) });
    expect(passoInicio(ctx({ now: brt("19:00"), ops })).text).toBe("Iniciou às 18h02");
  });

  it("5. compareceu?: antes do fim, perguntado, NÃO, disputa, decidido, falta", () => {
    expect(passoCompareceu(ctx()).text).toBe("Compareceu? Pergunta ao contratante depois do fim do turno (23h)");
    const flow = (status: string, extra: Record<string, unknown> = {}) =>
      opsCom({
        attendance: {
          status,
          autoReleaseStage: null,
          contractorDecision: null,
          providerDecision: null,
          adminOutcome: null,
          openedAt: iso("23:30"),
          ...extra,
        },
      });
    const depois = brt("23:50");
    expect(passoCompareceu(ctx({ now: depois, ops: flow("PENDING_CONTRACTOR_CONFIRMATION") })).text).toBe(
      "O contratante ainda não respondeu (perguntado às 23h30)",
    );
    const nao = passoCompareceu(ctx({ now: depois, ops: flow("PENDING_PROVIDER_CONFIRMATION", { contractorDecision: false }) }));
    expect(nao.text).toBe("O contratante disse que não foi · esperando Ana responder");
    expect(nao.link?.href).toBe("/verificacao-servicos?job=job-1");
    expect(passoCompareceu(ctx({ now: depois, ops: flow("SUPPORT_TICKET_REQUESTED") })).text).toBe(
      "Com o suporte: decidir a presença",
    );
    expect(passoCompareceu(ctx({ now: depois, ops: flow("REPASSE_RELEASED", { contractorDecision: true }) })).text).toBe(
      "O contratante confirmou a presença",
    );
    expect(passoCompareceu(ctx({ now: depois, ops: flow("REPASSE_RELEASED", { adminOutcome: "ATTENDED" }) })).text).toBe(
      "O suporte confirmou a presença",
    );
    expect(passoCompareceu(ctx({ now: depois, ops: flow("REFUND_REQUESTED", { providerDecision: false }) })).text).toBe(
      "Falta confirmada: Ana disse que não foi",
    );
    expect(passoCompareceu(ctx({ now: depois, ops: flow("REFUND_REQUESTED", { adminOutcome: "NO_SHOW" }) })).text).toBe(
      "Falta confirmada pelo suporte",
    );
  });

  it("5. 'Não está aqui' no meio do turno (caso de contestação aberto)", () => {
    const ops = opsCom({
      openSupportCases: [{ id: "c1", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: iso("18:40"), escalatedAt: null }],
    });
    expect(passoCompareceu(ctx({ now: brt("19:00"), ops })).text).toBe(
      "Com o suporte: o contratante disse às 18h40 que Ana não está lá",
    );
  });
});

describe("bloco Agora (telas.md a.7)", () => {
  it("antes do início: confirmado × não confirmado × sem pagamento", () => {
    expect(agoraFrase(ctx({ confirmedAt: iso("14:10") })).text).toBe("Começa em 2h10 (18h). Ana confirmou às 14h10.");
    expect(agoraFrase(ctx())).toMatchObject({ icon: "⚠", text: "Começa em 2h10 (18h). Ana ainda não confirmou." });
    expect(agoraFrase(ctx({ paymentStatus: "PENDING" })).text).toBe("Começa em 2h10 (18h). Falta o pagamento do contratante.");
  });

  it("turno começou e não iniciou; empresa perguntada aos +15", () => {
    const ops = opsCom({ presence: presencaCom("AWAITING_START", "Aguardando início") });
    expect(agoraFrase(ctx({ now: brt("18:12"), ops })).text).toBe("O turno começou há 12 min (18h). Ana ainda não iniciou.");
    const perguntado = opsCom({
      presence: presencaCom("AWAITING_START", "Aguardando início"),
      arrivalCheck: { askedAt: iso("18:15"), answer: null, answeredAt: null, outcome: null, autoStartedAt: null, autoStartUndoneAt: null },
    });
    expect(agoraFrase(ctx({ now: brt("18:20"), ops: perguntado })).text).toBe(
      "O turno começou há 20 min. O contratante foi perguntado às 18h15 se Ana chegou.",
    );
  });

  it("não chegou, com o suplente chamado", () => {
    const ops = detalhe({
      presence: presencaCom("NOT_ARRIVED_REPORTED", "Empresa avisou: não chegou"),
      arrivalCheck: { askedAt: iso("18:15"), answer: "NOT_ARRIVED", answeredAt: iso("18:17"), outcome: "CALLED", autoStartedAt: null, autoStartUndoneAt: null },
      reserves: [{ position: 1, candidacyId: "c-joao", name: "João Lima", status: "OFFERED" }],
    });
    expect(agoraFrase(ctx({ now: brt("18:20"), ops, operations: ops })).text).toBe(
      "Ana não chegou (contratante, 18h17). João, suplente 1, foi chamado.",
    );
  });

  it("em andamento: pelo freelancer, pelo sistema, pela empresa", () => {
    const ops = opsCom({ presence: presencaCom("STARTED", "x", { startedBy: "PROVIDER", startedAt: iso("18:02") }) });
    const app = detalhe({ start: { startedAt: iso("18:02"), startedBy: "PROVIDER", locationStatus: "INSIDE", distanceMeters: 80, autoStart: null } });
    expect(agoraFrase(ctx({ now: brt("19:40"), ops, operations: app })).text).toBe(
      "Em andamento. Ana iniciou às 18h02, pelo app, a 80 m do local. Termina em 3h20 (23h).",
    );
    const geo = opsCom({ presence: presencaCom("STARTED", "x", { startedBy: "SYSTEM_GEO", startedAt: iso("18:15") }) });
    expect(agoraFrase(ctx({ now: brt("20:15"), ops: geo })).text).toBe(
      "Em andamento. Iniciado automaticamente pela localização às 18h15. Termina em 2h45 (23h).",
    );
    const empresa = opsCom({ presence: presencaCom("STARTED", "x", { startedBy: "CONTRACTOR", startedAt: iso("18:16") }) });
    expect(agoraFrase(ctx({ now: brt("20:16"), ops: empresa })).text).toBe(
      "Em andamento. O contratante marcou que Ana chegou, às 18h16. Termina em 2h44 (23h).",
    );
  });

  it("disputa vence o andamento e o fim do turno (R5)", () => {
    const ops = opsCom({
      presence: presencaCom("IN_SUPPORT_REVIEW", "Em verificação pelo suporte"),
      openSupportCases: [{ id: "c1", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: iso("18:40"), escalatedAt: null }],
    });
    expect(agoraFrase(ctx({ now: brt("19:00"), ops })).text).toBe(
      "Com o suporte. O contratante disse às 18h40 que Ana não está lá. O pagamento de Ana fica retido até a decisão.",
    );
    const nao = opsCom({
      attendance: { status: "PENDING_PROVIDER_CONFIRMATION", autoReleaseStage: null, contractorDecision: false, providerDecision: null, adminOutcome: null, openedAt: iso("23:30") },
    });
    expect(agoraFrase(ctx({ now: brt("23:50"), ops: nao })).text).toBe("O contratante disse que Ana não foi. Esperando Ana responder.");
    const ticket = opsCom({
      attendance: { status: "SUPPORT_TICKET_REQUESTED", autoReleaseStage: null, contractorDecision: false, providerDecision: true, adminOutcome: null, openedAt: iso("23:30") },
    });
    expect(agoraFrase(ctx({ now: brt("23:50"), ops: ticket })).text).toBe("Com o suporte. Ana diz que foi; o contratante diz que não.");
  });

  it("turno acabou sem resposta; concluída; falta confirmada", () => {
    const fim = opsCom({ presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "x") });
    expect(agoraFrase(ctx({ now: brt("23:45"), ops: fim })).text).toBe(
      "O turno acabou há 45 min (23h). Falta o contratante confirmar se Ana foi.",
    );
    const ok = opsCom({
      presence: presencaCom("ATTENDED", "x"),
      attendance: { status: "REPASSE_RELEASED", autoReleaseStage: null, contractorDecision: true, providerDecision: null, adminOutcome: null, openedAt: iso("23:30") },
    });
    expect(agoraFrase(ctx({ now: brt("23:50"), ops: ok })).text).toBe("Concluída. O contratante confirmou a presença.");
    const falta = opsCom({ presence: presencaCom("NO_SHOW_CONFIRMED", "x") });
    expect(agoraFrase(ctx({ now: brt("23:50"), ops: falta }))).toMatchObject({ icon: "✕", text: "Falta confirmada." });
  });

  // Revisão ADM-2: o titular foi desvinculado depois do pagamento — a vaga volta a OPEN e o
  // serviço continua SCHEDULED. A frase não fala de um freelancer que não existe.
  it("vaga sem titular (desvinculado depois do pagamento): antes, durante e depois do turno", () => {
    const aguardando = opsCom({ presence: presencaCom("SCHEDULED", "Aguardando início") });
    expect(agoraFrase(ctx({ nome: null, semTitular: true, ops: aguardando }))).toMatchObject({
      icon: "⚠",
      text: "Começa em 2h10 (18h). A vaga está sem titular.",
    });
    const atrasado = opsCom({ presence: presencaCom("AWAITING_START", "Aguardando início") });
    const durante = agoraFrase(ctx({ nome: null, semTitular: true, now: brt("18:20"), ops: atrasado })).text;
    expect(durante).toBe("O turno começou há 20 min (18h). A vaga está sem titular.");
    expect(durante).not.toMatch(/não iniciou|confirmou/);
    const acabou = opsCom({ presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "x") });
    const depois = agoraFrase(ctx({ nome: null, semTitular: true, now: brt("23:45"), ops: acabou })).text;
    expect(depois).toBe("O turno acabou há 45 min (23h). A vaga ficou sem titular.");
    expect(depois).not.toMatch(/Falta o contratante confirmar/);
  });

  // Revisão ADM-5: a contestação da empresa (até 48 h depois) não some atrás do "Concluída".
  it("concluída com contestação da empresa aberta: o Agora avisa", () => {
    const contestada = opsCom({
      presence: presencaCom("ATTENDED", "x"),
      attendance: { status: "REPASSE_RELEASED", autoReleaseStage: null, contractorDecision: true, providerDecision: null, adminOutcome: null, openedAt: iso("23:30") },
      openContestation: true,
    });
    expect(agoraFrase(ctx({ now: brt("10:00", "30"), ops: contestada }))).toMatchObject({
      icon: "⚠",
      text: "Concluída. O contratante confirmou a presença, mas há uma contestação da empresa aberta.",
      tone: "alert",
    });
  });

  it("turno que vira o dia: o fim é no dia seguinte", () => {
    const ops = opsCom({ presence: presencaCom("STARTED", "x", { startedBy: "PROVIDER", startedAt: iso("22:00") }) });
    const c = ctx({ now: brt("23:00"), ops, shift: { startTime: iso("22:00"), endTime: iso("04:00") } });
    expect(agoraFrase(c).text).toBe("Em andamento. Ana iniciou às 22h. Termina em 5h (4h).");
  });
});

// Revisão ADM-5 (telas.md a.5): as linhas "Caso no suporte" e "Contestação da empresa" do cartão.
describe("avisos do suporte no cartão do Titular", () => {
  it("sem caso e sem contestação: nenhuma linha", () => {
    expect(avisosDoSuporte(ctx())).toEqual([]);
  });

  it("caso aberto na Fila (menos a contestação de presença, que já está no passo 5) e contestação", () => {
    const ops = opsCom({
      openSupportCases: [
        { id: "c1", reason: "NO_SHOW", status: "OPEN", openedAt: iso("18:20"), escalatedAt: null },
        { id: "c2", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: iso("18:40"), escalatedAt: null },
        { id: "c3", reason: "DAILY_CUTOFF", status: "IN_PROGRESS", openedAt: iso("16:30", "28"), escalatedAt: null },
      ],
      openContestation: true,
    });
    const linhas = avisosDoSuporte(ctx({ now: brt("19:00"), ops }));
    expect(linhas.map((l) => l.text)).toEqual([
      "Caso no suporte: Não chegou desde 18h20",
      "Caso no suporte: Corte diário desde 28/11, 16h30",
      "O contratante contestou este serviço",
    ]);
    expect(linhas.every((l) => l.icon === "⚠" && l.tone === "alert")).toBe(true);
    expect(linhas[0].link).toEqual({ href: "/fila-do-suporte", label: "Abrir o caso" });
    expect(linhas[2].link).toEqual({ href: "/contestacoes", label: "Abrir a contestação" });
  });

  it("motivo que o Admin não conhece: o código, nunca vazio", () => {
    const ops = opsCom({ openSupportCases: [{ id: "c1", reason: "OUTRO_MOTIVO", status: "OPEN", openedAt: iso("18:20"), escalatedAt: null }] });
    expect(avisosDoSuporte(ctx({ now: brt("19:00"), ops }))[0].text).toBe("Caso no suporte: OUTRO_MOTIVO desde 18h20");
  });
});

// Residual ADM-3 (API 6c88f199): o `ops.payout` traz o status do saque e a hora do pedido.
describe("pagamento falhou (residual ADM-3)", () => {
  const payout = (over: Partial<NonNullable<ReturnType<typeof opsCom>["payout"]>>) =>
    opsCom({ payout: { status: "COMPLETED", withdrawalStatus: null, withdrawalFailure: null, ...over } });
  const FINANCEIRO = { href: "/financeiro?aba=pagamentos-aos-freelancers", label: "Reenviar no Financeiro" };

  it("saque FAILED: diz que o Pix para a conta não saiu e quando o saque foi pedido", () => {
    const ops = payout({ withdrawalStatus: "FAILED", withdrawalFailure: { requestedAt: iso("23:50") } });
    expect(pagamentoFalhou(ctx({ now: brt("23:55"), ops }))).toEqual({
      icon: "⚠",
      text: "Pagamento falhou: o Pix para a conta de Ana não saiu (saque pedido às 23h50)",
      tone: "alert",
      link: FINANCEIRO,
    });
    // Saque parado há dias: o dia aparece.
    expect(pagamentoFalhou(ctx({ now: brt("10:00", "30"), ops }))?.text).toBe(
      "Pagamento falhou: o Pix para a conta de Ana não saiu (saque pedido em 29/11, às 23h50)",
    );
    // Sem a hora do pedido: a frase sem o parêntese.
    const semHora = payout({ withdrawalStatus: "FAILED", withdrawalFailure: { requestedAt: null } });
    expect(pagamentoFalhou(ctx({ ops: semHora }))?.text).toBe("Pagamento falhou: o Pix para a conta de Ana não saiu");
  });

  it("crédito FAILED (o repasse não saiu): a mesma linha, sem o link do saque", () => {
    expect(pagamentoFalhou(ctx({ ops: payout({ status: "FAILED" }) }))).toEqual({
      icon: "⚠",
      text: "Pagamento falhou: o Pix de Ana não saiu",
      tone: "alert",
    });
  });

  it("pago à mão (PAID_MANUALLY), saque feito, pendente, não pedido, campo ausente ou sem repasse: nada", () => {
    for (const withdrawalStatus of ["PAID_MANUALLY", "COMPLETED", "PENDING", null]) {
      expect(pagamentoFalhou(ctx({ ops: payout({ withdrawalStatus }) }))).toBeNull();
    }
    expect(pagamentoFalhou(ctx({ ops: opsCom({ payout: { status: "COMPLETED" } }) }))).toBeNull();
    expect(pagamentoFalhou(ctx({ ops: opsCom({ payout: null }) }))).toBeNull();
  });

  it("vaga sem titular: 'do freelancer' no lugar do nome", () => {
    const ops = payout({ withdrawalStatus: "FAILED", withdrawalFailure: { requestedAt: null } });
    expect(pagamentoFalhou(ctx({ nome: null, semTitular: true, ops }))?.text).toBe(
      "Pagamento falhou: o Pix para a conta do freelancer não saiu",
    );
  });
});
