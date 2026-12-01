import { describe, expect, it } from "vitest";

import { opsCom, presencaCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";
import type { VacancyOps } from "@/modules/admin/infrastructure/vacancy-ops-api";
import { calcularJanela } from "./support-actions";
import {
  acoesRevistas,
  resolverPendenciasRevistas,
  temAcaoComNivel,
  tiqueConta,
  tiqueDeOutroTitular,
  vagaRevistaDe,
  type VagaRevista,
} from "./support-actions-revistas";
import { resolveVacancyBucket } from "./vacancy-bucket";

/** Turno de sáb 29/11 das 18h às 23h (Brasília = UTC−3). */
const brt = (hhmm: string, dia = "29") => Date.parse(`2026-11-${dia}T${hhmm}:00-03:00`);
const iso = (hhmm: string, dia = "29") => new Date(brt(hhmm, dia)).toISOString();

function vaga(over: Partial<VagaRevista> = {}, ops: Partial<VacancyOps> = {}): VagaRevista {
  return {
    id: "vac-1",
    status: "CLOSED",
    startTime: iso("18:00"),
    endTime: iso("23:00"),
    createdAt: iso("09:00", "27"),
    job: { id: "job-1", status: "SCHEDULED" },
    paymentStatus: "PAID",
    providerName: "Ana Souza",
    titularDesde: iso("10:00", "27"),
    ops: opsCom(ops),
    ...over,
  };
}

const ids = (v: VagaRevista, agora: number, financeiro = false) =>
  acoesRevistas(v, agora, { financeiro, dia: "2026-11-29" }).map((a) => a.id);
const acao = (v: VagaRevista, agora: number, id: string, financeiro = false) =>
  acoesRevistas(v, agora, { financeiro, dia: "2026-11-29" }).find((a) => a.id === id);

describe("antes do turno", () => {
  it("B1 saudação: atenção, só entre 10 min e 24 h depois de criada (P1, P9)", () => {
    const v = vaga({ status: "OPEN", job: null, createdAt: iso("09:00") }, { pendingCandidacyCount: 0 });
    expect(acao(v, brt("09:05"), "saudacao")).toBeUndefined();
    expect(acao(v, brt("09:15"), "saudacao")?.nivel).toBe("atencao");
    const antiga = vaga({ status: "OPEN", job: null, createdAt: iso("09:00", "27") }, { pendingCandidacyCount: 0 });
    expect(acao(antiga, brt("09:15"), "saudacao")).toBeUndefined();
  });

  it("B2–B7 só sem candidato PENDENTE (P3), com a escada de níveis", () => {
    const v = vaga({ status: "OPEN", job: null }, { pendingCandidacyCount: 0 });
    // Faltam 30 h: B4 (48 h) já é urgente, B5 (24 h) ainda atenção.
    const agora = brt("12:00", "28");
    expect(acao(v, agora, "divulgar_grupo")).toMatchObject({ nivel: "urgente", tique: false });
    expect(acao(v, agora, "chamar_base_reputacao")?.nivel).toBe("urgente");
    expect(acao(v, agora, "enquete_grupo")?.nivel).toBe("urgente");
    expect(acao(v, agora, "divulgar_externo")?.nivel).toBe("atencao");
    expect(acao(v, agora, "chamar_base_reputacao")?.href).toBe("/mapa?vaga=vac-1&dia=2026-11-29&repor=1");
    expect(ids(v, agora)).not.toContain("cobrar_escolha");
  });

  it("B8–B11 com candidato pendente; B8 urgente e sem tique", () => {
    const v = vaga({ status: "OPEN", job: null }, { pendingCandidacyCount: 2 });
    const agora = brt("12:00", "28");
    expect(acao(v, agora, "cobrar_escolha")).toMatchObject({ nivel: "urgente", tique: false });
    expect(acao(v, agora, "ligar_contratante_escolha")).toMatchObject({ nivel: "atencao", atalho: "ligarContratante" });
    expect(ids(v, agora)).not.toContain("divulgar_grupo");
  });

  it("B12–B15 pelo pagamento (P4); faturada não cobra; B16 pago sem serviço", () => {
    const naoPago = vaga({ job: null, paymentStatus: "PENDING" });
    expect(ids(naoPago, brt("12:00"))).toEqual(
      expect.arrayContaining(["cobrar_pagamento", "realinhar_horario", "alinhar_deslocamento", "ligar_contratante_pagamento"]),
    );
    expect(acao(naoPago, brt("12:00"), "ligar_contratante_pagamento")?.nivel).toBe("atencao");
    expect(acao(naoPago, brt("16:30"), "ligar_contratante_pagamento")?.nivel).toBe("urgente");
    const faturada = vaga({ job: null, paymentStatus: "NONE", faturada: true, titularDesde: iso("11:00") });
    expect(ids(faturada, brt("12:00"))).not.toContain("cobrar_pagamento");
    expect(acao(faturada, brt("12:00"), "conferir_pago_sem_servico")).toMatchObject({ nivel: "urgente", tique: false });
    const recem = vaga({ job: null, paymentStatus: "PAID", titularDesde: iso("11:55") });
    expect(ids(recem, brt("12:00"))).not.toContain("conferir_pago_sem_servico");
  });

  it("B17 some com a confirmação (P2); B18/B19 depois dela; B19 some com o sinal de chegada", () => {
    const semConfirmar = vaga();
    expect(acao(semConfirmar, brt("12:00"), "cobrar_confirmacao")).toMatchObject({
      nivel: "urgente",
      tique: false,
      someQuando: "Some sozinha quando Ana confirmar.",
    });
    const confirmou = vaga({}, { providerConfirmedAt: iso("10:00") });
    expect(ids(confirmou, brt("12:00"))).not.toContain("cobrar_confirmacao");
    expect(acao(confirmou, brt("12:00"), "passar_regras")).toMatchObject({ nivel: "urgente", pessoal: true });
    expect(acao(confirmou, brt("12:00"), "confirmar_deslocamento")?.nivel).toBe("atencao");
    expect(acao(confirmou, brt("15:00"), "confirmar_deslocamento")?.nivel).toBe("urgente");
    const chegou = vaga({ arrivalSignal: { status: "INSIDE" } }, { providerConfirmedAt: iso("10:00") });
    expect(ids(chegou, brt("17:50"))).not.toContain("confirmar_deslocamento");
  });
});

describe("começo e durante o turno", () => {
  it("B20: não iniciou — atenção, urgente a partir de +15 min; some com o início ou a resposta", () => {
    const v = vaga({}, { providerConfirmedAt: iso("10:00"), presence: presencaCom("AWAITING_START", "Aguardando início") });
    expect(acao(v, brt("18:05"), "ligar_nao_iniciou")).toMatchObject({
      nivel: "atencao",
      label: "Ligar para Ana: ainda não iniciou",
      atalho: "ligarFreelancer",
      atalhoExtra: "whatsappFreelancer",
    });
    expect(acao(v, brt("18:16"), "ligar_nao_iniciou")?.nivel).toBe("urgente");
    const respondeu = vaga({}, {
      arrivalCheck: { askedAt: iso("18:15"), answer: "ARRIVED", answeredAt: iso("18:16"), outcome: null, autoStartedAt: null, autoStartUndoneAt: null },
    });
    expect(ids(respondeu, brt("18:20"))).not.toContain("ligar_nao_iniciou");
    const iniciou = vaga({ job: { id: "job-1", status: "IN_PROGRESS" } }, { presence: presencaCom("STARTED", "x", { startedBy: "PROVIDER", startedAt: iso("18:02") }) });
    expect(ids(iniciou, brt("18:20"))).not.toContain("ligar_nao_iniciou");
    expect(ids(iniciou, brt("18:20"))).toEqual(["orientar_conduta", "checar_contratante_turno"]);
  });

  it("B21 suplente chamado; B22 não chegou sem suplente; B22 também com caso de resgate", () => {
    const chamado = vaga({}, {
      arrivalCheck: { askedAt: iso("18:15"), answer: "NOT_ARRIVED", answeredAt: iso("18:17"), outcome: "CALLED", autoStartedAt: null, autoStartUndoneAt: null },
    });
    expect(ids(chamado, brt("18:20"))).toContain("acompanhar_suplente");
    expect(ids(chamado, brt("18:20"))).not.toContain("repor_freelancer");
    const semSuplente = vaga({}, {
      arrivalCheck: { askedAt: iso("18:15"), answer: "NOT_ARRIVED", answeredAt: iso("18:17"), outcome: "NO_RESERVE", autoStartedAt: null, autoStartUndoneAt: null },
    });
    expect(acao(semSuplente, brt("18:20"), "repor_freelancer")).toMatchObject({ nivel: "urgente", rotuloAtalho: "Achar substituto no mapa" });
    const resgate = vaga({}, { openSupportCases: [{ id: "c", reason: "ALL_FAILED", status: "OPEN", openedAt: iso("17:00"), escalatedAt: null }] });
    expect(ids(resgate, brt("17:30"))).toContain("repor_freelancer");
    // Titular saiu depois do pagamento: vaga reaberta com serviço.
    const reaberta = vaga({ status: "OPEN" }, { pendingCandidacyCount: 0 });
    expect(ids(reaberta, brt("12:00"))).toContain("repor_freelancer");
    // O turno acabou: some.
    expect(ids(semSuplente, brt("23:10"))).not.toContain("repor_freelancer");
  });

  // Revisão ADM-2: titular desvinculado depois do pagamento — vaga OPEN, serviço SCHEDULED. Só
  // "Repor o freelancer"; nada de ligar/confirmar com um titular que não existe.
  it("vaga sem titular durante o turno: B22 sem B20/B17/B23; depois do turno, sem B27", () => {
    const reaberta = vaga({ status: "OPEN", providerName: null }, {
      presence: presencaCom("AWAITING_START", "Aguardando início"),
      pendingCandidacyCount: 0,
    });
    const lista = ids(reaberta, brt("18:20"));
    expect(lista).toContain("repor_freelancer");
    expect(lista).not.toContain("ligar_nao_iniciou");
    expect(lista).not.toContain("cobrar_confirmacao");
    const geo = vaga({ status: "OPEN", providerName: null, job: { id: "job-1", status: "IN_PROGRESS" } }, {
      presence: presencaCom("STARTED", "x", { startedBy: "SYSTEM_GEO", startedAt: iso("18:15") }),
    });
    expect(ids(geo, brt("18:30"))).not.toContain("confirmar_inicio_automatico");
    const acabou = vaga({ status: "OPEN", providerName: null }, {
      presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "Turno acabou · falta a empresa confirmar"),
    });
    expect(ids(acabou, brt("23:45"))).not.toContain("lembrar_confirmar_presenca");
  });

  it("B23 só com início pelo sistema", () => {
    const geo = vaga({ job: { id: "job-1", status: "IN_PROGRESS" } }, {
      presence: presencaCom("STARTED", "x", { startedBy: "SYSTEM_GEO", startedAt: iso("18:15") }),
    });
    expect(acao(geo, brt("18:30"), "confirmar_inicio_automatico")).toMatchObject({ nivel: "atencao", tique: true });
  });

  it("disputa no turno vence: só B24 (e nada de B20/B22/B23)", () => {
    const v = vaga({ job: { id: "job-1", status: "IN_PROGRESS" } }, {
      presence: presencaCom("IN_SUPPORT_REVIEW", "Em verificação pelo suporte", { startedBy: "SYSTEM_GEO", startedAt: iso("18:15") }),
      openSupportCases: [{ id: "c", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: iso("18:40"), escalatedAt: null }],
    });
    const lista = ids(v, brt("19:00"));
    expect(lista).toEqual(["decidir_presenca_turno"]);
    expect(acao(v, brt("19:00"), "decidir_presenca_turno")?.href).toBe("/verificacao-servicos?job=job-1");
  });

  it("disputa no turno sem o caso na Fila (chave do caso desligada): B24 pelo fluxo", () => {
    const v = vaga({ job: { id: "job-1", status: "IN_PROGRESS" } }, {
      presence: presencaCom("IN_SUPPORT_REVIEW", "Em verificação pelo suporte", { startedBy: "PROVIDER", startedAt: iso("18:02") }),
      attendance: { status: "PENDING_PROVIDER_CONFIRMATION", autoReleaseStage: null, contractorDecision: false, providerDecision: null, adminOutcome: null, openedAt: iso("18:40") },
    });
    expect(ids(v, brt("19:00"))).toEqual(["decidir_presenca_turno"]);
  });
});

describe("depois do turno", () => {
  const fluxo = (status: string, extra: Record<string, unknown> = {}) => ({
    status,
    autoReleaseStage: null,
    contractorDecision: null,
    providerDecision: null,
    adminOutcome: null,
    openedAt: iso("23:00"),
    ...extra,
  });

  it("B27: lembrar de confirmar; urgente quando a régua manda ao suporte (não iniciado, fim + 1h40)", () => {
    const v = vaga({}, { presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "x"), attendance: fluxo("PENDING_CONTRACTOR_CONFIRMATION") });
    expect(acao(v, brt("23:30"), "lembrar_confirmar_presenca")?.nivel).toBe("atencao");
    expect(acao(v, Date.parse("2026-11-30T00:45:00-03:00"), "lembrar_confirmar_presenca")?.nivel).toBe("urgente");
    const pelaPessoa = vaga({ job: { id: "job-1", status: "IN_PROGRESS" } }, {
      presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "x", { startedBy: "PROVIDER", startedAt: iso("18:02") }),
      attendance: fluxo("PENDING_CONTRACTOR_CONFIRMATION"),
    });
    expect(acao(pelaPessoa, Date.parse("2026-11-30T00:45:00-03:00"), "lembrar_confirmar_presenca")?.nivel).toBe("atencao");
  });

  it("B28 ouvir o freelancer (urgente quando escalado); B29 decidir; disputa tira B27", () => {
    const nao = vaga({}, {
      attendance: fluxo("PENDING_PROVIDER_CONFIRMATION"),
      openSupportCases: [{ id: "c", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: iso("23:41"), escalatedAt: null }],
    });
    expect(ids(nao, brt("23:50"))).toEqual(["ouvir_freelancer_falta"]);
    expect(acao(nao, brt("23:50"), "ouvir_freelancer_falta")?.nivel).toBe("atencao");
    const escalado = vaga({}, {
      attendance: fluxo("PENDING_PROVIDER_CONFIRMATION"),
      openSupportCases: [{ id: "c", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: iso("23:41"), escalatedAt: iso("23:45", "30") }],
    });
    expect(acao(escalado, brt("23:50", "30"), "ouvir_freelancer_falta")?.nivel).toBe("urgente");
    const ticket = vaga({}, { attendance: fluxo("SUPPORT_TICKET_REQUESTED") });
    expect(acao(ticket, brt("23:50"), "decidir_presenca")).toMatchObject({ nivel: "urgente", atalho: "decidirPresenca" });
  });

  it("B30/B31 só com presença confirmada (P13); B30 urgente 24 h depois; falta não pede avaliação", () => {
    const ok = vaga({ job: { id: "job-1", status: "COMPLETED" } }, {
      presence: presencaCom("ATTENDED", "Concluída"),
      feedback: { contractor: false, provider: false },
    });
    expect(acao(ok, brt("23:30"), "pedir_avaliacao_contratante")).toMatchObject({ nivel: "atencao", tique: false });
    expect(acao(ok, brt("23:30", "30"), "pedir_avaliacao_contratante")?.nivel).toBe("urgente");
    expect(acao(ok, brt("23:30"), "pedir_avaliacao_freela")?.nivel).toBeNull();
    expect(acao(ok, brt("23:30"), "pedir_avaliacao_contratante")?.hint).not.toMatch(/repasse/);
    const avaliou = vaga({ job: { id: "job-1", status: "COMPLETED" } }, {
      presence: presencaCom("ATTENDED", "Concluída"),
      feedback: { contractor: true, provider: false },
    });
    expect(ids(avaliou, brt("23:30"))).not.toContain("pedir_avaliacao_contratante");
    const falta = vaga({ job: { id: "job-1", status: "COMPLETED" } }, {
      presence: presencaCom("NO_SHOW_CONFIRMED", "Falta confirmada"),
      feedback: { contractor: false, provider: false },
    });
    expect(ids(falta, brt("23:30"))).toEqual(["registrar_ocorrencia"]);
  });

  it("sai depois de 7 dias", () => {
    const v = vaga({}, { presence: presencaCom("SHIFT_ENDED_AWAITING_CONTRACTOR", "x"), attendance: fluxo("PENDING_CONTRACTOR_CONFIRMATION") });
    expect(ids(v, Date.parse("2026-12-07T23:30:00-03:00"))).toEqual([]);
  });
});

describe("pagamento (B33) e permissão", () => {
  it("só quem tem Financeiro vê o pagamento que falhou", () => {
    const v = vaga({ job: { id: "job-1", status: "COMPLETED" } }, { presence: presencaCom("ATTENDED", "x"), payout: { status: "FAILED" } });
    expect(ids(v, brt("23:30"), false)).not.toContain("pagamento_falhou");
    expect(acao(v, brt("23:30"), "pagamento_falhou", true)).toMatchObject({ nivel: "urgente", label: "Pagamento de Ana falhou" });
    const pago = vaga({ job: { id: "job-1", status: "COMPLETED" } }, { presence: presencaCom("ATTENDED", "x"), payout: { status: "COMPLETED" } });
    expect(ids(pago, brt("23:30"), true)).not.toContain("pagamento_falhou");
  });

  // Revisão ADM-3: o crédito saiu (repasse COMPLETED) mas o saque falhou na conta (caso de 17/10,
  // Woovi TOO_MANY_REQUESTS). Só aparece quando a API mandar `withdrawalStatus`; sem o campo,
  // como antes.
  it("saque que falhou (repasse COMPLETED com withdrawalStatus FAILED) também é B33", () => {
    const saque = vaga({ job: { id: "job-1", status: "COMPLETED" } }, {
      presence: presencaCom("ATTENDED", "x"),
      payout: { status: "COMPLETED", withdrawalStatus: "FAILED" },
    });
    expect(acao(saque, brt("23:30"), "pagamento_falhou", true)).toMatchObject({ nivel: "urgente", label: "Pagamento de Ana falhou" });
    expect(ids(saque, brt("23:30"), false)).not.toContain("pagamento_falhou");
    const sacou = vaga({ job: { id: "job-1", status: "COMPLETED" } }, {
      presence: presencaCom("ATTENDED", "x"),
      payout: { status: "COMPLETED", withdrawalStatus: "COMPLETED" },
    });
    expect(ids(sacou, brt("23:30"), true)).not.toContain("pagamento_falhou");
    const semCampo = vaga({ job: { id: "job-1", status: "COMPLETED" } }, { presence: presencaCom("ATTENDED", "x"), payout: { status: "COMPLETED", withdrawalStatus: null } });
    expect(ids(semCampo, brt("23:30"), true)).not.toContain("pagamento_falhou");
  });
});

describe("tiques (P8, P11) e pendências", () => {
  it("tique de outro titular não vale para a ação pessoal", () => {
    const passar = { id: "passar_regras", label: "", hint: "", criticaAbaixoDeHoras: null, tique: true, pessoal: true };
    expect(tiqueConta(passar, { at: iso("09:00", "27") }, iso("10:00", "27"))).toBe(false);
    expect(tiqueDeOutroTitular(passar, { at: iso("09:00", "27") }, iso("10:00", "27"))).toBe(true);
    expect(tiqueConta(passar, { at: iso("11:00", "27") }, iso("10:00", "27"))).toBe(true);
    const dadoAcao = { id: "cobrar_confirmacao", label: "", hint: "", criticaAbaixoDeHoras: null, tique: false };
    expect(tiqueConta(dadoAcao, { at: iso("11:00", "27") }, null)).toBe(false);
    const grupo = { id: "divulgar_grupo", label: "", hint: "", criticaAbaixoDeHoras: null, tique: false };
    expect(tiqueConta(grupo, { at: iso("11:00", "27") }, null)).toBe(true);
  });

  it("pendências: urgentes no banner, 'Ticar' só as de conversa, prioridade pelo nível depois do início", () => {
    const v = vaga({}, { providerConfirmedAt: null, presence: presencaCom("AWAITING_START", "x") });
    const agora = brt("18:20");
    const janela = calcularJanela(v, agora);
    const p = resolverPendenciasRevistas(v, "confirmed", janela, () => undefined, agora, { financeiro: false });
    expect(p.criticasPendentes.map((a) => a.id)).toEqual(["ligar_nao_iniciou"]);
    expect(p.ticaveisPendentes).toEqual([]);
    expect(p.prioridade).toBe("urgente");
    expect(temAcaoComNivel(p)).toBe(true);
    const fechada = vaga({ job: { id: "job-1", status: "COMPLETED" } }, {
      presence: presencaCom("ATTENDED", "x"),
      feedback: { contractor: true, provider: true },
    });
    const tarde = Date.parse("2026-12-01T10:00:00-03:00");
    const q = resolverPendenciasRevistas(fechada, "completedReviewed", calcularJanela(fechada, tarde), () => undefined, tarde, { financeiro: false });
    expect(q.total).toBe(0);
    expect(q.prioridade).toBe("normal");
  });
});

describe("etapa com o bloco (P3, P12, P13) e o adaptador", () => {
  it("só candidato pendente põe em 'Aguardando seleção'", () => {
    const futuro = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
    const base = { status: "OPEN", startTime: futuro, endTime: futuro, candidacyCount: 3 };
    expect(resolveVacancyBucket(base)).toBe("awaitingSelection");
    expect(resolveVacancyBucket({ ...base, ops: opsCom({ pendingCandidacyCount: 0 }) })).toBe("open");
    expect(resolveVacancyBucket({ ...base, ops: opsCom({ pendingCandidacyCount: 1 }) })).toBe("awaitingSelection");
  });

  it("falta confirmada vai para Concluída; avaliações do bloco nas abertas", () => {
    const job = { status: "COMPLETED" };
    expect(resolveVacancyBucket({ status: "CLOSED", job })).toBe("completedAwaitingReview");
    expect(
      resolveVacancyBucket({ status: "CLOSED", job, ops: opsCom({ presence: presencaCom("NO_SHOW_CONFIRMED", "x") }) }),
    ).toBe("completedReviewed");
    expect(
      resolveVacancyBucket({ status: "OPEN", job, ops: opsCom({ feedback: { contractor: true, provider: true } }) }),
    ).toBe("completedReviewed");
  });

  it("sem o bloco (ausente ou nulo), a vaga segue a régua de hoje", () => {
    const raw = { id: "v", status: "OPEN", startTime: iso("18:00"), endTime: iso("23:00") };
    expect(vagaRevistaDe(raw)).toBeNull();
    expect(vagaRevistaDe({ ...raw, ops: null })).toBeNull();
    expect(vagaRevistaDe({ ...raw, ops: opsCom(), paymentMethod: "INVOICE" })?.faturada).toBe(true);
  });
});
