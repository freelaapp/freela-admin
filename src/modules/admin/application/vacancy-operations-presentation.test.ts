import { describe, expect, it } from "vitest";

import type { VacancyOperations } from "../infrastructure/vacancy-ops-api";
import { opsCom, presencaCom } from "./vacancy-ops.test-fixtures";
import {
  agoraFrase,
  avisosDoSuporte,
  casaDaVaga,
  desfazerConfirmacao,
  desfazerErro,
  desfazerResultado,
  distanciaFalada,
  motivoSemDesvincular,
  numerosDoFreelancer,
  pagamentoFalhou,
  passoChegada,
  passoCompareceu,
  passoConfirmou,
  passoInicio,
  podeDesfazerInicioAutomatico,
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
      "A empresa disse que não chegou, às 18h17",
    );
    const sinal = detalhe({ arrivalSignal: { text: "Chegou às 17h52, a 80 m (app)", status: "INSIDE", capturedAt: iso("17:52") } });
    expect(passoChegada(ctx({ operations: sinal }))).toMatchObject({ icon: "✓", text: "Chegou às 17h52, a 80 m (app)" });
    const marcou = opsCom({
      arrivalCheck: { askedAt: iso("18:15"), answer: "ARRIVED", answeredAt: iso("18:16"), outcome: "STARTED", autoStartedAt: null, autoStartUndoneAt: null },
    });
    expect(passoChegada(ctx({ now: brt("18:30"), ops: marcou })).text).toBe("A empresa marcou que chegou, às 18h16");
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
      "Iniciado pela empresa às 18h02",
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
    // Residual API-6: o suporte também desfaz (o `ops` não diz quem): frase sem autor.
    expect(passoInicio(ctx({ now: brt("19:00"), operations: desfeito })).text).toBe(
      "Início automático desfeito às 18h40: avisaram que Ana não estava lá",
    );
  });

  it("4. sem o detalhe (/operations): só o horário da lista, sem dizer como", () => {
    const ops = opsCom({ presence: presencaCom("STARTED", "Iniciado pelo freelancer, 18h02", { startedBy: "PROVIDER", startedAt: iso("18:02") }) });
    expect(passoInicio(ctx({ now: brt("19:00"), ops })).text).toBe("Iniciou às 18h02");
  });

  it("5. compareceu?: antes do fim, perguntado, NÃO, disputa, decidido, falta", () => {
    expect(passoCompareceu(ctx()).text).toBe("Compareceu? Pergunta à empresa depois do fim do turno (23h)");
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
      "A empresa ainda não respondeu (perguntada às 23h30)",
    );
    const nao = passoCompareceu(ctx({ now: depois, ops: flow("PENDING_PROVIDER_CONFIRMATION", { contractorDecision: false }) }));
    expect(nao.text).toBe("A empresa disse que não foi · esperando Ana responder");
    expect(nao.link?.href).toBe("/verificacao-servicos?job=job-1");
    expect(passoCompareceu(ctx({ now: depois, ops: flow("SUPPORT_TICKET_REQUESTED") })).text).toBe(
      "Com o suporte: decidir a presença",
    );
    expect(passoCompareceu(ctx({ now: depois, ops: flow("REPASSE_RELEASED", { contractorDecision: true }) })).text).toBe(
      "A empresa confirmou a presença",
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
      "Com o suporte: a empresa disse às 18h40 que Ana não está lá",
    );
  });
});

describe("bloco Agora (telas.md a.7)", () => {
  it("antes do início: confirmado × não confirmado × sem pagamento", () => {
    expect(agoraFrase(ctx({ confirmedAt: iso("14:10") })).text).toBe("Começa em 2h10 (18h). Ana confirmou às 14h10.");
    expect(agoraFrase(ctx())).toMatchObject({ icon: "⚠", text: "Começa em 2h10 (18h). Ana ainda não confirmou." });
    expect(agoraFrase(ctx({ paymentStatus: "PENDING" })).text).toBe("Começa em 2h10 (18h). Falta o pagamento da empresa.");
  });

  it("turno começou e não iniciou; empresa perguntada aos +15", () => {
    const ops = opsCom({ presence: presencaCom("AWAITING_START", "Aguardando início") });
    expect(agoraFrase(ctx({ now: brt("18:12"), ops })).text).toBe("O turno começou há 12 min (18h). Ana ainda não iniciou.");
    const perguntado = opsCom({
      presence: presencaCom("AWAITING_START", "Aguardando início"),
      arrivalCheck: { askedAt: iso("18:15"), answer: null, answeredAt: null, outcome: null, autoStartedAt: null, autoStartUndoneAt: null },
    });
    expect(agoraFrase(ctx({ now: brt("18:20"), ops: perguntado })).text).toBe(
      "O turno começou há 20 min. A empresa foi perguntada às 18h15 se Ana chegou.",
    );
  });

  it("não chegou, com o suplente chamado", () => {
    const ops = detalhe({
      presence: presencaCom("NOT_ARRIVED_REPORTED", "Empresa avisou: não chegou"),
      arrivalCheck: { askedAt: iso("18:15"), answer: "NOT_ARRIVED", answeredAt: iso("18:17"), outcome: "CALLED", autoStartedAt: null, autoStartUndoneAt: null },
      reserves: [{ position: 1, candidacyId: "c-joao", name: "João Lima", status: "OFFERED" }],
    });
    expect(agoraFrase(ctx({ now: brt("18:20"), ops, operations: ops })).text).toBe(
      "Ana não chegou (empresa, 18h17). João, suplente 1, foi chamado.",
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
      "Em andamento. A empresa marcou que Ana chegou, às 18h16. Termina em 2h44 (23h).",
    );
  });

  it("disputa vence o andamento e o fim do turno (R5)", () => {
    const ops = opsCom({
      presence: presencaCom("IN_SUPPORT_REVIEW", "Em verificação pelo suporte"),
      openSupportCases: [{ id: "c1", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: iso("18:40"), escalatedAt: null }],
    });
    expect(agoraFrase(ctx({ now: brt("19:00"), ops })).text).toBe(
      "Com o suporte. A empresa disse às 18h40 que Ana não está lá. O pagamento de Ana fica retido até a decisão.",
    );
    const nao = opsCom({
      attendance: { status: "PENDING_PROVIDER_CONFIRMATION", autoReleaseStage: null, contractorDecision: false, providerDecision: null, adminOutcome: null, openedAt: iso("23:30") },
    });
    expect(agoraFrase(ctx({ now: brt("23:50"), ops: nao })).text).toBe("A empresa disse que Ana não foi. Esperando Ana responder.");
    const ticket = opsCom({
      attendance: { status: "SUPPORT_TICKET_REQUESTED", autoReleaseStage: null, contractorDecision: false, providerDecision: true, adminOutcome: null, openedAt: iso("23:30") },
    });
    expect(agoraFrase(ctx({ now: brt("23:50"), ops: ticket })).text).toBe("Com o suporte. Ana diz que foi; a empresa diz que não.");
  });

  it("turno acabou sem resposta; concluída; falta confirmada", () => {
    const fim = opsCom({ presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "x") });
    expect(agoraFrase(ctx({ now: brt("23:45"), ops: fim })).text).toBe(
      "O turno acabou há 45 min (23h). Falta a empresa confirmar se Ana foi.",
    );
    const ok = opsCom({
      presence: presencaCom("ATTENDED", "x"),
      attendance: { status: "REPASSE_RELEASED", autoReleaseStage: null, contractorDecision: true, providerDecision: null, adminOutcome: null, openedAt: iso("23:30") },
    });
    expect(agoraFrase(ctx({ now: brt("23:50"), ops: ok })).text).toBe("Concluída. A empresa confirmou a presença.");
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
    expect(depois).not.toMatch(/Falta a empresa confirmar/);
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
      text: "Concluída. A empresa confirmou a presença, mas há uma contestação dela aberta.",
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
      "A empresa contestou este serviço",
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

// Residual API-6 (API fbd1c873): o suporte desfaz o início automático pela localização.
describe("desfazer o início automático (residual API-6)", () => {
  const PRINCIPAL = {
    candidacyId: "cand-ana",
    providerId: "p-ana",
    userId: "u-ana",
    name: "Ana Souza",
    phone: null,
    confirmedAt: null,
    prestart: null,
  };
  const autoStart = (over: { undoneAt?: string | null; startedBy?: "SYSTEM_GEO" | "PROVIDER" } = {}) =>
    detalhe({
      principal: PRINCIPAL,
      arrivalSignal: { text: "Chegou às 17h52, a 80 m (app)", status: "INSIDE", capturedAt: iso("17:52") },
      start: {
        startedAt: over.undoneAt ? null : iso("18:15"),
        startedBy: over.undoneAt ? null : (over.startedBy ?? "SYSTEM_GEO"),
        locationStatus: null,
        distanceMeters: null,
        autoStart: { at: iso("18:15"), distanceMeters: 80, undoneAt: over.undoneAt ?? null, undoneByUserId: null },
      },
    });

  it("só com o serviço iniciado pelo sistema, não desfeito, no turno, sem fluxo e com titular", () => {
    const ok = autoStart();
    expect(podeDesfazerInicioAutomatico(ctx({ now: brt("18:30"), operations: ok, ops: ok }))).toBe(true);
    // O freelancer tocou "Iniciar" depois (adoção): o início é dele.
    const adotado = autoStart({ startedBy: "PROVIDER" });
    expect(podeDesfazerInicioAutomatico(ctx({ now: brt("18:30"), operations: adotado, ops: adotado }))).toBe(false);
    // Já desfeito.
    const desfeito = autoStart({ undoneAt: iso("18:40") });
    expect(podeDesfazerInicioAutomatico(ctx({ now: brt("18:50"), operations: desfeito, ops: desfeito }))).toBe(false);
    // O turno acabou (a API responde 422).
    expect(podeDesfazerInicioAutomatico(ctx({ now: brt("23:00"), operations: ok, ops: ok }))).toBe(false);
    // Fluxo do "Compareceu?" aberto (a API responde 409).
    const comFluxo = { ...ok, attendance: { status: "PENDING_CONTRACTOR_CONFIRMATION", autoReleaseStage: null, contractorDecision: null, providerDecision: null, adminOutcome: null, openedAt: iso("18:20") } };
    expect(podeDesfazerInicioAutomatico(ctx({ now: brt("18:30"), operations: comFluxo, ops: comFluxo }))).toBe(false);
    // Só o bloco da lista (sem o detalhe /operations, que é da versão da API com a rota).
    const lista = opsCom({ presence: presencaCom("STARTED", "Iniciado automaticamente", { startedBy: "SYSTEM_GEO", startedAt: iso("18:15") }) });
    expect(podeDesfazerInicioAutomatico(ctx({ now: brt("18:30"), ops: lista, operations: null }))).toBe(false);
    // Sem titular.
    const semPrincipal = { ...ok, principal: null };
    expect(podeDesfazerInicioAutomatico(ctx({ now: brt("18:30"), operations: semPrincipal, ops: semPrincipal }))).toBe(false);
    expect(podeDesfazerInicioAutomatico(ctx({ now: brt("18:30"), operations: ok, ops: ok, semTitular: true }))).toBe(false);
  });

  it("depois do desfazer, nenhuma frase diz que foi a empresa (pode ter sido o suporte)", () => {
    const check = { askedAt: null, answer: "NOT_ARRIVED" as const, answeredAt: iso("18:40"), outcome: "CALLED", autoStartedAt: iso("18:15"), autoStartUndoneAt: iso("18:40") };
    const ops = detalhe({
      ...autoStart({ undoneAt: iso("18:40") }),
      presence: presencaCom("NOT_ARRIVED_REPORTED", "Empresa avisou: não chegou"),
      arrivalCheck: check,
      reserves: [{ position: 1, candidacyId: "c-joao", name: "João Lima", status: "OFFERED" }],
    });
    const c = ctx({ now: brt("18:45"), ops, operations: ops });
    expect(passoChegada(c).text).toBe("Avisaram que não chegou, às 18h40 (início automático desfeito)");
    expect(passoInicio(c).text).toBe("Início automático desfeito às 18h40: avisaram que Ana não estava lá");
    expect(agoraFrase(c).text).toBe("Ana não chegou (início automático desfeito, 18h40). João, suplente 1, foi chamado.");
    for (const t of [passoChegada(c).text, passoInicio(c).text, agoraFrase(c).text]) expect(t).not.toMatch(/a empresa|contratante/i);
    // Sem o desfazer, o "Não chegou" da empresa continua como hoje.
    const empresa = opsCom({ arrivalCheck: { ...check, autoStartedAt: null, autoStartUndoneAt: null } });
    expect(passoChegada(ctx({ now: brt("18:45"), ops: empresa })).text).toBe("A empresa disse que não chegou, às 18h40");
  });

  it("confirmação: a prova do início e o que acontece", () => {
    const ok = autoStart();
    const conf = desfazerConfirmacao(ctx({ now: brt("18:30"), operations: ok, ops: ok }));
    expect(conf.titulo).toBe("Desfazer o início automático de Ana?");
    expect(conf.prova).toBe(
      "O sistema iniciou o serviço às 18h15 pela localização do app de Ana (o app marcou a chegada às 17h52). Use só quando a empresa avisar que Ana não está lá: confira com a empresa antes.",
    );
    expect(conf.consequencias).toEqual([
      "o serviço volta a agendado (o início das 18h15 é desfeito);",
      'segue o caminho do "Não chegou": registramos uma falta para Ana, que pode contestar;',
      "se a vaga tiver suplente, ele é chamado como no \"Não chegou\" de hoje; sem suplente, a vaga entra na Fila do suporte;",
      "se Ana tocar em Iniciar depois, o serviço volta a andar e a falta sai sozinha.",
    ]);
    // Sem o sinal dentro do raio: a prova sem o parêntese.
    const semSinal = { ...ok, arrivalSignal: null };
    expect(desfazerConfirmacao(ctx({ now: brt("18:30"), operations: semSinal, ops: semSinal })).prova).toBe(
      "O sistema iniciou o serviço às 18h15 pela localização do app de Ana. Use só quando a empresa avisar que Ana não está lá: confira com a empresa antes.",
    );
  });

  it("resultado com dois suplentes chamados juntos", () => {
    expect(
      desfazerResultado("Ana Souza", { outcome: "UNDONE_NOT_ARRIVED", consequence: { kind: "CALLED", reserveFirstName: "João", position: 1, expiresAt: iso("18:55"), alsoOfferedTo: [{ name: "Carla Dias", position: 2, expiresAt: iso("18:57") }] }, reportedAt: iso("18:40") }, new Date(iso("18:40"))),
    ).toBe("Início desfeito. Registramos que Ana não chegou e chamamos João e Carla. Quem aceitar primeiro até 18h57 entra no lugar.");
  });

  it("resultado com dois chamados e sem prazo: sem hora", () => {
    expect(
      desfazerResultado("Ana Souza", { outcome: "UNDONE_NOT_ARRIVED", consequence: { kind: "CALLED", reserveFirstName: "João", position: 1, expiresAt: null, alsoOfferedTo: [{ name: "Carla Dias", position: 2, expiresAt: null }] }, reportedAt: null } as never, brt("18:40")),
    ).toBe("Início desfeito. Registramos que Ana não chegou e chamamos João e Carla. Quem aceitar primeiro entra no lugar.");
  });

  it("resultado: suplente chamado, à espera do OK, sem suplente, cron, já avisado e Iniciar no meio", () => {
    const now = brt("18:40");
    expect(
      desfazerResultado("Ana Souza", { outcome: "UNDONE_NOT_ARRIVED", consequence: { kind: "CALLED", reserveFirstName: "João", position: 1, expiresAt: iso("18:55") }, reportedAt: iso("18:40") }, now),
    ).toBe("Início desfeito. Registramos que Ana não chegou e chamamos João (suplente 1), que tem até 18h55 para aceitar.");
    expect(
      desfazerResultado("Ana Souza", { outcome: "UNDONE_NOT_ARRIVED", consequence: { kind: "CALLED", reserveFirstName: null, position: null, expiresAt: null, approvalRequestId: "ap-1" }, reportedAt: iso("18:40") }, now),
    ).toBe("Início desfeito. Registramos que Ana não chegou. A chamada do suplente espera o OK da empresa.");
    expect(
      desfazerResultado("Ana Souza", { outcome: "UNDONE_NOT_ARRIVED", consequence: { kind: "CALLED", reserveFirstName: null, position: null, expiresAt: null }, reportedAt: iso("18:40") }, now),
    ).toBe("Início desfeito. Registramos que Ana não chegou e abrimos a chamada do suplente.");
    expect(
      desfazerResultado("Ana Souza", { outcome: "UNDONE_NOT_ARRIVED", consequence: { kind: "NO_RESERVE", supportNewsBy: iso("19:10"), canCallAnother: false }, reportedAt: iso("18:40") }, now),
    ).toBe("Início desfeito. Registramos que Ana não chegou. A vaga não tem suplente agora: o caso está na Fila do suporte (a empresa espera notícia até 19h10).");
    expect(
      desfazerResultado("Ana Souza", { outcome: "UNDONE_NOT_ARRIVED", consequence: { kind: "NO_RESERVE", supportNewsBy: null, canCallAnother: false }, reportedAt: iso("18:40") }, now),
    ).toBe("Início desfeito. Registramos que Ana não chegou. A vaga não tem suplente agora.");
    expect(desfazerResultado("Ana Souza", { outcome: "UNDONE_NOT_ARRIVED", consequence: null, reportedAt: iso("18:40") }, now)).toBe(
      "Início desfeito. Registramos que Ana não chegou. O suplente ou o caso na Fila saem no próximo minuto.",
    );
    expect(desfazerResultado("Ana Souza", { outcome: "ALREADY_REPORTED", consequence: null, reportedAt: iso("18:38") }, now)).toBe(
      "Alguém já tinha avisado às 18h38 que Ana não chegou. Nada mudou agora.",
    );
    expect(desfazerResultado("Ana Souza", { outcome: "JOB_STARTED", consequence: null, reportedAt: iso("18:40") }, now)).toBe(
      "Ana tocou em Iniciar enquanto você desfazia: o serviço segue, iniciado pelo freelancer.",
    );
  });

  it("erros: chave desligada e API de antes escondem o botão; 409 e 422 com texto do suporte", () => {
    expect(desfazerErro({ status: 404, code: "FEATURE_DISABLED", message: "x" })).toEqual({
      text: "O desfazer do início automático está desligado agora.",
      indisponivel: true,
      tentarDeNovo: false,
    });
    expect(desfazerErro({ status: 404, code: null, message: "Cannot POST" })).toEqual({
      text: "Esta versão da API ainda não tem o desfazer do início automático.",
      indisponivel: true,
      tentarDeNovo: false,
    });
    // Rota que não existe: o filtro global da API manda `code: HttpStatus[404]` = "NOT_FOUND".
    expect(
      desfazerErro({ status: 404, code: "NOT_FOUND", message: "Cannot POST /v1/bars-restaurants/admin/vacancies/vac-1/auto-start/undo" }),
    ).toEqual({
      text: "Esta versão da API ainda não tem o desfazer do início automático.",
      indisponivel: true,
      tentarDeNovo: false,
    });
    // Os 404 da própria rota não tiram o botão.
    expect(desfazerErro({ status: 404, code: "VACANCY_NOT_FOUND", message: null })).toEqual({
      text: "A vaga não foi encontrada. Ela pode ter sido apagada.",
      indisponivel: false,
      tentarDeNovo: false,
    });
    expect(desfazerErro({ status: 404, code: "ARRIVAL_CHECK_NOT_FOUND", message: null })).toEqual({
      text: "Esta vaga não tem o registro do início automático. Veja como ela está.",
      indisponivel: false,
      tentarDeNovo: false,
    });
    expect(desfazerErro({ status: 409, code: "NOT_HERE_REPLACED", message: "A vaga mudou enquanto você respondia." }).text).toBe(
      "A vaga mudou: outra pessoa é a titular agora. Veja como ela está.",
    );
    expect(desfazerErro({ status: 409, code: "NOT_HERE_NOT_AUTO_START", message: null }).text).toBe(
      "A vaga mudou: o serviço não está mais iniciado pelo sistema. Veja como ela está.",
    );
    expect(desfazerErro({ status: 409, code: "NOT_HERE_ALREADY_DECIDED", message: null }).text).toBe(
      "A vaga mudou: a presença já foi decidida. Veja como ela está.",
    );
    expect(desfazerErro({ status: 409, code: "NOT_HERE_CANCELLED", message: null }).text).toBe(
      "A vaga mudou: ela foi cancelada. Veja como ela está.",
    );
    // A mensagem da API do 422 fala com o contratante; o suporte lê outra.
    const fim = desfazerErro({ status: 422, code: "NOT_HERE_SHIFT_ENDED", message: 'O turno já acabou. Responda na pergunta "O freelancer compareceu?", na vaga.' });
    expect(fim.text).toBe('O turno já acabou: a presença agora se decide pelo "Compareceu?" e, se houver dúvida, na Verificação de serviços.');
    expect(fim.text).not.toMatch(/Responda/);
    expect(desfazerErro({ status: 403, code: "FORBIDDEN", message: null }).text).toBe(
      "Você não tem a permissão de Vagas para desfazer o início.",
    );
    expect(desfazerErro({ status: null, code: null, message: null })).toEqual({
      text: "Não foi possível desfazer agora. Verifique a conexão e tente de novo.",
      indisponivel: false,
      tentarDeNovo: true,
    });
    expect(desfazerErro({ status: 503, code: null, message: null }).tentarDeNovo).toBe(true);
  });
});

// Revisão de 02/12: o "Desvincular da vaga" à vista só fica vivo quando a API aceita
// (admin-remove-candidacy.handler: recusa IN_PROGRESS, COMPLETED e repasse da vaga).
describe("por que não dá para desvincular o titular", () => {
  const JA_COMECOU = "O serviço já começou. Não dá para desvincular.";
  const TERMINOU = "O serviço já terminou. Não dá para desvincular.";
  const PAGAMENTO = "Já há pagamento ao freelancer nesta vaga. Não dá para desvincular.";

  it("serviço agendado (ou cancelado), sem início nem repasse: vale", () => {
    expect(motivoSemDesvincular("SCHEDULED", ctx())).toBeNull();
    expect(motivoSemDesvincular("CANCELLED", ctx())).toBeNull();
    // Sem serviço (vaga ainda sem pagamento) e fora do modo operacional (sem ctx).
    expect(motivoSemDesvincular(undefined, ctx())).toBeNull();
    expect(motivoSemDesvincular(null)).toBeNull();
    expect(motivoSemDesvincular("SCHEDULED")).toBeNull();
  });

  it("concluído sem ninguém tocar em 'Iniciar' (início nulo): não vale, 'já terminou'", () => {
    // "Compareceu" da empresa, "Finalizar e pagar" ou liberação automática: só COMPLETED e endedAt.
    expect(motivoSemDesvincular("COMPLETED", ctx())).toBe(TERMINOU);
    expect(motivoSemDesvincular("COMPLETED")).toBe(TERMINOU);
    // "Terminou" vem antes do "começou": nada de apontar o "Desfazer início automático".
    const iniciado = opsCom({ presence: presencaCom("STARTED", "Em andamento", { startedAt: iso("18:05") }) });
    expect(motivoSemDesvincular("COMPLETED", ctx({ ops: iniciado }), { podeDesfazerInicio: true })).toBe(TERMINOU);
  });

  it("com repasse da vaga: não vale, mesmo com o serviço agendado", () => {
    expect(motivoSemDesvincular("SCHEDULED", ctx({ ops: opsCom({ payout: { status: "FAILED" } }) }))).toBe(PAGAMENTO);
    // API antiga sem o campo: não se sabe; a API decide.
    expect(motivoSemDesvincular("SCHEDULED", ctx({ ops: { ...opsCom(), payout: undefined as never } }))).toBeNull();
  });

  it("em andamento ou com início gravado: 'já começou' (com o desfazer quando ele aparece)", () => {
    expect(motivoSemDesvincular("IN_PROGRESS")).toBe(JA_COMECOU);
    expect(motivoSemDesvincular("IN_PROGRESS", ctx())).toBe(JA_COMECOU);
    const pelaPresenca = opsCom({ presence: presencaCom("STARTED", "Em andamento", { startedAt: iso("18:05") }) });
    expect(motivoSemDesvincular("SCHEDULED", ctx({ ops: pelaPresenca }))).toBe(JA_COMECOU);
    const peloDetalhe = detalhe({
      start: { startedAt: iso("18:05"), startedBy: "PROVIDER", locationStatus: null, distanceMeters: null, autoStart: null },
    });
    expect(motivoSemDesvincular(undefined, ctx({ ops: peloDetalhe, operations: peloDetalhe }))).toBe(JA_COMECOU);
    expect(motivoSemDesvincular("IN_PROGRESS", ctx(), { podeDesfazerInicio: true })).toBe(
      'O serviço já começou. Não dá para desvincular. Se ele não está lá, use "Desfazer início automático" logo acima.',
    );
  });
});

describe("vaga congelada (ops.presence.paymentUnderReview)", () => {
  const presence = { ...presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "Congelada: ninguém disse se foi")!, paymentUnderReview: true as const };
  const perguntada = {
    status: "PENDING_CONTRACTOR_CONFIRMATION",
    autoReleaseStage: "NEEDS_SUPPORT",
    contractorDecision: null,
    providerDecision: null,
    adminOutcome: null,
    openedAt: "2026-11-30T17:00:00.000Z",
  };
  const c = ctx({ now: new Date("2026-12-02T12:00:00.000Z"), ops: opsCom({ presence, attendance: perguntada }) });

  it("o Agora diz que o pagamento está parado, e não só que falta a empresa", () => {
    const linha = agoraFrase(c);
    expect(linha.text).toContain("o pagamento está parado até alguém responder");
    expect(linha.text).not.toContain("Falta a empresa");
    expect(linha.tone).toBe("alert");
  });

  it("o passo Compareceu? diz congelada e leva à decisão, com ou sem a pergunta aberta", () => {
    for (const attendance of [perguntada, null]) {
      const linha = passoCompareceu({ ...c, ops: opsCom({ presence, attendance }) });
      expect(linha.text).toMatch(/^Congelada: ninguém disse se .+ foi\. O pagamento está parado\.$/);
      expect(linha).toMatchObject({ icon: "⚠", tone: "alert" });
      expect(linha.link?.label).toBe("Decidir em Verificação de serviços");
    }
  });

  it("a decisão já tomada vence o campo", () => {
    const linha = passoCompareceu({
      ...c,
      ops: opsCom({ presence, attendance: { ...perguntada, status: "REPASSE_RELEASED", contractorDecision: true } }),
    });
    expect(linha.text).toBe("A empresa confirmou a presença");
  });
});
