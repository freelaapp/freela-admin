import { describe, expect, it } from "vitest";

import type {
  VacancyPrestartCheck,
  VacancyReserveChange,
  VacancyReservesView,
} from "../infrastructure/admin-api";
import type { PresenceStage, VacancyOperations } from "../infrastructure/vacancy-ops-api";
import {
  confirmacoesPorTelefone,
  contagemDaVaga,
  motivoSemSuplente,
  quemSaiuDaVaga,
  saidasDaLista,
  seloDoSuplente,
  seloDoTitular,
  statusDoLugarVazio,
  statusSemTitular,
  type PersonChip,
  type TitularChipKind,
} from "./who-works-chips";
import type { OpsContext } from "./vacancy-operations-presentation";
import { opsCom, presencaCom } from "./vacancy-ops.test-fixtures";

const brt = (hhmm: string, dia = "07") => new Date(`2026-12-${dia}T${hhmm}:00-03:00`);

const ctx = (over: Partial<OpsContext> = {}, agora = "10:30"): OpsContext => ({
  now: brt(agora),
  shift: { startTime: brt("09:30").toISOString(), endTime: brt("17:30").toISOString() },
  nome: "Maria Eduarda Miguel Brando",
  ops: opsCom(),
  operations: null,
  confirmedAt: null,
  reviewHref: "/verificacao-servicos?job=job-1",
  ...over,
});

const comPresenca = (stage: PresenceStage, over: Partial<OpsContext["ops"]> = {}, c: Partial<OpsContext> = {}, agora?: string) =>
  ctx({ ops: opsCom({ presence: presencaCom(stage, stage), ...over }), ...c }, agora);

const check = (over: Partial<VacancyPrestartCheck> = {}): VacancyPrestartCheck => ({
  status: "SENT",
  skipReason: null,
  voidReason: null,
  sentAt: brt("06:30").toISOString(),
  deadlineAt: brt("07:30").toISOString(),
  answeredAt: null,
  answerChannel: null,
  answeredLate: false,
  contractorDecision: null,
  ...over,
});

const sinalDentro = {
  arrivalSignal: { text: "Chegou às 9h22, a 80 m (app)", status: "INSIDE" },
} as unknown as VacancyOperations;

const kind = (c: PersonChip) => c.kind;

describe("seloDoTitular: a tabela de 12 regras", () => {
  it("1. Com o suporte: disputa aberta ou IN_SUPPORT_REVIEW", () => {
    const c = seloDoTitular(comPresenca("IN_SUPPORT_REVIEW"));
    expect(c).toMatchObject({ kind: "COM_O_SUPORTE", texto: "Com o suporte", icone: "⚠" });
    expect(c.link?.href).toBe("/verificacao-servicos?job=job-1");
    const disputa = ctx({
      ops: opsCom({
        openSupportCases: [{ id: "c1", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: brt("10:00").toISOString(), escalatedAt: null }],
      }),
    });
    expect(kind(seloDoTitular(disputa))).toBe("COM_O_SUPORTE");
  });

  it("1. disputa aberta + falta já decidida: o detalhe não diz 'Falta confirmada' sob o selo do suporte", () => {
    const c = seloDoTitular(
      ctx({
        ops: opsCom({
          presence: presencaCom("NO_SHOW_CONFIRMED", "x"),
          attendance: { status: "REFUND_REQUESTED", autoReleaseStage: null, contractorDecision: false, providerDecision: false, adminOutcome: "NO_SHOW", openedAt: brt("10:00").toISOString() },
          openSupportCases: [{ id: "c1", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: brt("10:00").toISOString(), escalatedAt: null }],
        }),
      }),
    );
    expect(c.kind).toBe("COM_O_SUPORTE");
    expect(c.detalhe).not.toMatch(/Falta confirmada/);
    expect(c.detalhe).toMatch(/caso aberto no suporte/);
  });

  it("2. Não foi: NO_SHOW_CONFIRMED, REFUND_REQUESTED e NOT_ARRIVED_REPORTED", () => {
    expect(kind(seloDoTitular(comPresenca("NO_SHOW_CONFIRMED")))).toBe("NAO_FOI");
    expect(kind(seloDoTitular(comPresenca("SCHEDULED", { attendance: { status: "REFUND_REQUESTED", autoReleaseStage: null, contractorDecision: null, providerDecision: null, adminOutcome: "NO_SHOW", openedAt: brt("10:00").toISOString() } })))).toBe("NAO_FOI");
    const aviso = seloDoTitular(
      comPresenca("NOT_ARRIVED_REPORTED", {
        arrivalCheck: { askedAt: brt("09:45").toISOString(), answer: "NOT_ARRIVED", answeredAt: brt("09:52").toISOString(), outcome: null, autoStartedAt: null, autoStartUndoneAt: null },
      }),
    );
    expect(aviso.kind).toBe("NAO_FOI");
    expect(aviso.detalhe).toBe(
      "A empresa avisou às 9h52 que Maria não chegou. Fica registrada uma falta; Maria pode contestar.",
    );
  });

  it("3. Foi: ATTENDED e repasse liberado", () => {
    expect(kind(seloDoTitular(comPresenca("ATTENDED")))).toBe("FOI");
    expect(
      kind(seloDoTitular(comPresenca("STARTED", { attendance: { status: "REPASSE_RELEASED", autoReleaseStage: null, contractorDecision: true, providerDecision: null, adminOutcome: null, openedAt: brt("10:00").toISOString() } }))),
    ).toBe("FOI");
  });

  it("4. A confirmar: o turno acabou e a empresa não disse", () => {
    const c = seloDoTitular(comPresenca("SHIFT_ENDED_AWAITING_CONTRACTOR", {}, {}, "17:40"));
    expect(c).toMatchObject({ kind: "A_CONFIRMAR", texto: "A confirmar" });
    expect(c.detalhe).toContain("O turno acabou às 17h30. Falta a empresa dizer se Maria foi.");
  });

  it("5. Em andamento (e não 'Trabalhando')", () => {
    const c = seloDoTitular(
      comPresenca("STARTED", { presence: presencaCom("STARTED", "x", { startedBy: "PROVIDER", startedAt: brt("09:40").toISOString() }) }),
    );
    expect(c).toMatchObject({ kind: "EM_ANDAMENTO", texto: "Em andamento", icone: "▶" });
    expect(c.detalhe).toContain("9h40");
  });

  it("5. STARTED depois de um 'não chegou' dá Em andamento", () => {
    const c = seloDoTitular(
      comPresenca("STARTED", {
        arrivalCheck: { askedAt: brt("09:45").toISOString(), answer: "NOT_ARRIVED", answeredAt: brt("09:50").toISOString(), outcome: null, autoStartedAt: null, autoStartUndoneAt: null },
      }),
    );
    expect(c.kind).toBe("EM_ANDAMENTO");
  });

  it("6. Chegou: sinal dentro, ou a empresa marcou que chegou", () => {
    const c = seloDoTitular(comPresenca("AWAITING_START", {}, { operations: sinalDentro }));
    expect(c).toMatchObject({ kind: "CHEGOU", texto: "Chegou" });
    expect(c.detalhe).toBe("Chegou às 9h22, a 80 m (app). Ainda não tocou em Iniciar.");
    const empresa = seloDoTitular(
      comPresenca("SCHEDULED", {
        arrivalCheck: { askedAt: null, answer: "ARRIVED", answeredAt: brt("09:47").toISOString(), outcome: null, autoStartedAt: null, autoStartUndoneAt: null },
      }),
    );
    expect(empresa.kind).toBe("CHEGOU");
    expect(empresa.detalhe).toContain("A empresa marcou que chegou, às 9h47.");
  });

  it("7. Disse que não vai (com a decisão da empresa)", () => {
    const sem = seloDoTitular(comPresenca("SCHEDULED", {}, { confirmedAt: brt("08:00", "05").toISOString() }, "07:30"), check({ status: "DECLINED", answeredAt: brt("07:10").toISOString() }));
    expect(sem).toMatchObject({ kind: "DISSE_QUE_NAO_VAI", tone: "bad" });
    expect(sem.detalhe).toBe("Avisou às 7h10, na confirmação do dia. A empresa ainda não decidiu.");
    const manteve = seloDoTitular(comPresenca("SCHEDULED", {}, {}, "07:30"), check({ status: "DECLINED", answeredAt: brt("07:10").toISOString(), contractorDecision: "KEEP" }));
    expect(manteve.detalhe).toContain("A empresa decidiu manter.");
  });

  it("8. 'A caminho' nunca aparece (campo da API ainda não existe)", () => {
    const comCampo = { approach: "EN_ROUTE" } as unknown as VacancyOperations;
    for (const stage of ["SCHEDULED", "AWAITING_START"] as const) {
      const c = seloDoTitular(comPresenca(stage, {}, { operations: comCampo }));
      expect(c.texto).not.toMatch(/caminho/i);
      expect(c.detalhe).not.toMatch(/caminho/i);
    }
  });

  it("9. o caso do print: confirmou, turno começou há 1h, sem sinal de chegada = Ainda não iniciou, nunca Confirmou", () => {
    const c = seloDoTitular(
      comPresenca(
        "AWAITING_START",
        { arrivalCheck: { askedAt: brt("09:45").toISOString(), answer: null, answeredAt: null, outcome: null, autoStartedAt: null, autoStartUndoneAt: null } },
        { confirmedAt: brt("20:34", "05").toISOString() },
        "10:30",
      ),
      check({ status: "CONFIRMED", answeredAt: brt("18:00", "06").toISOString(), answerChannel: "in_app" }),
    );
    expect(c).toMatchObject({ kind: "AINDA_NAO_INICIOU", texto: "Ainda não iniciou", icone: "⚠", tone: "bad" });
    expect(c.texto).not.toBe("Confirmou");
    expect(c.detalhe).toContain("O turno começou há 1h (9h30). Sem sinal de chegada.");
    expect(c.detalhe).toContain("A empresa foi perguntada às 9h45 e ainda não respondeu.");
    expect(c.detalhe).toContain("Confirmou em 05/12, às 20h34");
    expect(c.detalhe).toContain("Confirmação do dia: vai (18h, app)");
  });

  it("10. Não respondeu: aceite, confirmação do dia enviada e vencida", () => {
    const aceite = seloDoTitular(comPresenca("SCHEDULED", {}, {}, "06:00"));
    expect(aceite).toMatchObject({ kind: "NAO_RESPONDEU", detalhe: "Ainda não confirmou o aceite." });
    const conf = { confirmedAt: brt("20:00", "05").toISOString() };
    const enviada = seloDoTitular(comPresenca("SCHEDULED", {}, conf, "07:00"), check());
    expect(enviada.kind).toBe("NAO_RESPONDEU");
    expect(enviada.detalhe).toBe("Confirmação do dia enviada às 6h30, sem resposta.");
    const vencida = seloDoTitular(comPresenca("SCHEDULED", {}, conf, "07:40"), check({ status: "NO_RESPONSE" }));
    expect(vencida.detalhe).toBe("Não respondeu à confirmação do dia (prazo 7h30).");
  });

  it("11. Confirmou", () => {
    const c = seloDoTitular(
      comPresenca("SCHEDULED", {}, { confirmedAt: brt("20:34", "05").toISOString() }, "06:00"),
      check({ status: "CONFIRMED", answeredAt: brt("06:40").toISOString(), answerChannel: "in_app" }),
    );
    expect(c).toMatchObject({ kind: "CONFIRMOU", texto: "Confirmou", icone: "✓" });
    expect(c.detalhe).toBe("Confirmou em 05/12, às 20h34 · Confirmação do dia: vai (6h40, app)");
  });

  it("12. Sem dado de presença: presença nula depois do início, ou estágio que não cabe", () => {
    expect(kind(seloDoTitular(ctx({}, "10:30")))).toBe("SEM_DADO");
    expect(seloDoTitular(ctx({}, "10:30")).detalhe).toBe("Veja os passos abaixo.");
  });

  it("presença nula antes do início: Confirmou ou Não respondeu", () => {
    expect(kind(seloDoTitular(ctx({}, "08:00")))).toBe("NAO_RESPONDEU");
    expect(kind(seloDoTitular(ctx({ confirmedAt: brt("20:00", "05").toISOString() }, "08:00")))).toBe("CONFIRMOU");
  });

  it("precedência: disputa antes de falta", () => {
    const c = seloDoTitular(
      comPresenca("NO_SHOW_CONFIRMED", {
        openSupportCases: [{ id: "c1", reason: "ATTENDANCE_DISPUTE", status: "OPEN", openedAt: brt("10:00").toISOString(), escalatedAt: null }],
      }),
    );
    expect(c.kind).toBe("COM_O_SUPORTE");
  });
});

describe("coerência com o 'Agora': cada estágio só dá os selos que a tabela permite", () => {
  const PERMITIDOS: Record<PresenceStage, TitularChipKind[]> = {
    SCHEDULED: ["CONFIRMOU", "NAO_RESPONDEU", "DISSE_QUE_NAO_VAI", "CHEGOU"],
    AWAITING_START: ["AINDA_NAO_INICIOU", "CHEGOU", "DISSE_QUE_NAO_VAI"],
    NOT_ARRIVED_REPORTED: ["NAO_FOI"],
    NO_SHOW_CONFIRMED: ["NAO_FOI"],
    STARTED: ["EM_ANDAMENTO"],
    SHIFT_ENDED_AWAITING_CONTRACTOR: ["A_CONFIRMAR"],
    ATTENDED: ["FOI"],
    IN_SUPPORT_REVIEW: ["COM_O_SUPORTE"],
  };
  const variacoes: Array<{ confirmedAt: string | null; prestart: VacancyPrestartCheck | null; operations: VacancyOperations | null }> = [
    { confirmedAt: null, prestart: null, operations: null },
    { confirmedAt: brt("20:00", "05").toISOString(), prestart: check({ status: "CONFIRMED" }), operations: null },
    { confirmedAt: brt("20:00", "05").toISOString(), prestart: check({ status: "DECLINED" }), operations: null },
    { confirmedAt: brt("20:00", "05").toISOString(), prestart: check({ status: "NO_RESPONSE" }), operations: null },
    { confirmedAt: null, prestart: null, operations: sinalDentro },
  ];

  for (const stage of Object.keys(PERMITIDOS) as PresenceStage[]) {
    it(`${stage}`, () => {
      for (const v of variacoes) {
        const c = seloDoTitular(comPresenca(stage, {}, { confirmedAt: v.confirmedAt, operations: v.operations }, "10:30"), v.prestart);
        expect(PERMITIDOS[stage]).toContain(c.kind);
        expect(c.texto).not.toMatch(/caminho/i);
      }
    });
  }
});

describe("confirmacoesPorTelefone", () => {
  it("só antes do início; aceite se não confirmou; confirmação do dia se enviada ou vencida", () => {
    const a = confirmacoesPorTelefone(comPresenca("SCHEDULED", {}, {}, "06:00"), check());
    expect(a).toEqual({ aceite: true, confirmacaoDoDia: true });
    expect(confirmacoesPorTelefone(comPresenca("STARTED"), check())).toEqual({ aceite: false, confirmacaoDoDia: false });
    expect(confirmacoesPorTelefone(comPresenca("SCHEDULED", {}, { confirmedAt: "2026-12-05T10:00:00Z" }, "06:00"), check({ status: "CONFIRMED" }))).toEqual({ aceite: false, confirmacaoDoDia: false });
  });
});

describe("suplentes e quem saiu da vaga", () => {
  it("aguardando: posição, validade e sugestão do sistema", () => {
    const c = seloDoSuplente({ position: 2, status: "HELD", candidacyId: "c2", approval: { status: "PROPOSED" } as never }, { holdUntil: brt("10:15").toISOString() });
    expect(c).toMatchObject({ kind: "SUPLENTE_AGUARDANDO", texto: "Suplente 2 · aguardando" });
    expect(c.detalhe).toBe("Vale até 10h15. Só recebe mensagem se houver chamada. Sugestão do sistema, sem OK da empresa.");
  });

  it("chamado: com a hora do prazo, ou 'Chamado agora' sem ela", () => {
    const openCall = { offeredTo: { candidacyId: "c1", name: "João", position: 1, expiresAt: brt("18:32").toISOString() } } as never;
    const c = seloDoSuplente({ position: 1, status: "OFFERED", candidacyId: "c1" }, { openCall });
    expect(c.texto).toBe("Chamado · até 18h32");
    expect(c.detalhe).toBe("Se não aceitar até 18h32, chamamos o próximo.");
    expect(seloDoSuplente({ position: 1, status: "OFFERED", candidacyId: "c1" }).texto).toBe("Chamado agora");
  });

  it("saiu da vaga: mais nova primeiro, sem o titular de agora e sem repetidos, nunca o código cru", () => {
    const view = {
      history: {
        calls: [],
        principalChanges: [
          { id: "1", kind: "SUBSTITUTED", fromCandidacyId: "velho", toCandidacyId: "x", reason: "PRINCIPAL_WITHDREW", note: null, actorKind: "ADMIN", occurredAt: brt("08:00").toISOString() },
          { id: "2", kind: "SUBSTITUTED", fromCandidacyId: "bruno", toCandidacyId: "x", reason: "CODIGO_NOVO_DA_API", note: null, actorKind: "ALIEN", occurredAt: brt("17:40", "06").toISOString() },
          { id: "3", kind: "SUBSTITUTED", fromCandidacyId: "velho", toCandidacyId: "x", reason: "PRESTART_DECLINED", note: null, actorKind: "CONTRACTOR", occurredAt: brt("07:00", "05").toISOString() },
          { id: "4", kind: "SUBSTITUTED", fromCandidacyId: "atual", toCandidacyId: "y", reason: "PRINCIPAL_WITHDREW", note: null, actorKind: "ADMIN", occurredAt: brt("07:00", "04").toISOString() },
          { id: "5", kind: "RELEASED", fromCandidacyId: null, toCandidacyId: null, reason: "PRINCIPAL_WITHDREW", note: null, actorKind: "ADMIN", occurredAt: brt("07:00", "03").toISOString() },
        ],
      },
    } as unknown as VacancyReservesView;
    const r = quemSaiuDaVaga(view, [{ id: "velho", providerName: "Carlos Velho" }], "atual", brt("10:30"));
    expect(r.map((x) => x.candidacyId)).toEqual(["velho", "bruno"]);
    expect(r[0].nome).toBe("Carlos Velho");
    expect(r[0].chip.detalhe).toBe('às 8h: Desistiu da vaga ("Não vou mais") · pelo suporte');
    expect(r[1].nome).toBe("Freelancer que saiu");
    expect(r[1].chip.detalhe).toBe("em 06/12, às 17h40: Saiu da vaga");
    expect(r[0].chip).toMatchObject({ kind: "SAIU_DA_VAGA", texto: "Saiu da vaga" });
  });
});

describe("contagem e saídas da lista", () => {
  it("frases da contagem", () => {
    expect(contagemDaVaga(true, 2)).toBe("1 titular e 2 suplentes");
    expect(contagemDaVaga(true, 1)).toBe("1 titular e 1 suplente");
    expect(contagemDaVaga(true, 0)).toBe("1 titular e 0 suplentes agora");
    expect(contagemDaVaga(false, 2)).toBe("Sem titular e 2 suplentes");
  });

  it("saidasDaLista: conta cada pessoa uma vez, sem 'desfazer a escolha' e sem quem está na lista agora", () => {
    const l = (candidacyId: string, releaseReason: string | null, releasedAt: string | null, designatedAt = "2026-12-07T10:00:00Z") =>
      ({ candidacyId, releaseReason, releasedAt, designatedAt }) as VacancyReserveChange;
    const view = {
      chosen: [{ candidacyId: "d" }],
      history: {
        calls: [],
        principalChanges: [],
        reserveChanges: [
          l("a", "HOLD_ENDED", "2026-12-07T13:00:00Z", "2026-12-07T10:00:00Z"),
          l("a", "REORDERED", "2026-12-07T12:00:00Z", "2026-12-07T09:00:00Z"),
          l("b", "CHOICE_UNDONE", "2026-12-07T12:00:00Z"),
          l("c", null, null),
          // Reordenada ou recolocada: a linha antiga tem saída, mas a pessoa está na lista agora.
          l("d", "REORDERED", "2026-12-07T12:00:00Z", "2026-12-07T08:00:00Z"),
          // Saiu e voltou: a linha mais recente (sem saída) vale.
          l("e", "REORDERED", "2026-12-07T11:00:00Z", "2026-12-07T08:00:00Z"),
          l("e", null, null, "2026-12-07T11:00:00Z"),
        ],
      },
    } as unknown as VacancyReservesView;
    expect(saidasDaLista(view)).toBe(1);
  });

  it("recolocar não vira 'ninguém ativo': todo mundo que saiu está na lista de novo", () => {
    const view = {
      enabled: true,
      holdUntil: "2026-12-07T23:00:00-03:00",
      chosen: [{ candidacyId: "a" }],
      history: { calls: [], principalChanges: [], reserveChanges: [{ candidacyId: "a", releaseReason: "REORDERED", releasedAt: "2026-12-07T12:00:00Z", designatedAt: "2026-12-07T09:00:00Z" }] },
    } as unknown as VacancyReservesView;
    expect(saidasDaLista(view)).toBe(0);
  });
});

describe("motivoSemSuplente (as 7 linhas de 2.5 e a API sem reserveChanges)", () => {
  const titularRisco = (): PersonChip => seloDoTitular(comPresenca("AWAITING_START"));
  const titularOk = (): PersonChip => seloDoTitular(comPresenca("STARTED"));
  const mudanca = (reason: string, at: string, candidacyId = "a") =>
    ({ candidacyId, releaseReason: reason, releasedAt: at }) as VacancyReserveChange;
  const view = (over: Partial<VacancyReservesView> & { mudancas?: VacancyReserveChange[] | undefined } = {}): VacancyReservesView => {
    const { mudancas, ...resto } = over;
    return {
      enabled: true,
      max: 2,
      holdUntil: brt("23:00").toISOString(),
      principal: null,
      reserves: [],
      eligible: [],
      openCall: null,
      history: { calls: [], principalChanges: [], ...(mudancas ? { reserveChanges: mudancas } : {}) },
      ...resto,
    } as VacancyReservesView;
  };
  const base = { now: brt("10:30"), nomeTitular: "Maria Eduarda" };

  it("1. suplentes desligados", () => {
    const r = motivoSemSuplente({ ...base, view: view({ enabled: false }), seloTitular: titularRisco() });
    expect(r).toMatchObject({ kind: "DESLIGADO", texto: "Suplentes desligados agora.", acoes: [] });
  });

  it("2. a lista acabou quando o titular começou", () => {
    const r = motivoSemSuplente({ ...base, view: view({ mudancas: [mudanca("PRINCIPAL_STARTED", brt("09:40").toISOString())] }), seloTitular: titularOk() });
    expect(r.kind).toBe("ACABOU_QUANDO_COMECOU");
    expect(r.texto).toBe("A lista de suplentes acabou quando Maria começou, às 9h40.");
  });

  it("3. prazo acabou: vermelho com titular em risco, cinza nos outros", () => {
    const v = view({ holdUntil: brt("10:15").toISOString(), mudancas: [mudanca("HOLD_ENDED", brt("10:15").toISOString())] });
    const urgente = motivoSemSuplente({ ...base, view: v, seloTitular: titularRisco() });
    expect(urgente).toMatchObject({ kind: "PRAZO_ACABOU_URGENTE", tone: "bad", icone: "⚠", acoes: ["MAPA", "WHATSAPP_EMPRESA"] });
    expect(urgente.texto).toBe("Sem suplente para chamar. O prazo dos suplentes acabou às 10h15. Se Maria não for, é preciso achar outra pessoa.");
    const calmo = motivoSemSuplente({ ...base, view: v, seloTitular: titularOk() });
    expect(calmo).toMatchObject({ kind: "PRAZO_ACABOU", tone: "none", texto: "O prazo dos suplentes acabou às 10h15." });
  });

  it("3. API sem reserveChanges: vale agora > holdUntil", () => {
    const v = view({ holdUntil: brt("10:15").toISOString() });
    expect(motivoSemSuplente({ ...base, view: v, seloTitular: titularRisco() }).kind).toBe("PRAZO_ACABOU_URGENTE");
    const aindaValendo = view({ holdUntil: brt("23:00").toISOString() });
    expect(motivoSemSuplente({ ...base, view: aindaValendo, seloTitular: titularRisco() }).kind).toBe("PADRAO");
  });

  it("4. ninguém ativo: todos saíram", () => {
    const v = view({
      canReinstate: true,
      canChoose: true,
      candidates: [{} as never],
      mudancas: [mudanca("ACCEPTED_ELSEWHERE", brt("09:00").toISOString(), "a"), mudanca("CANDIDACY_GONE", brt("09:10").toISOString(), "b")],
    });
    const r = motivoSemSuplente({ ...base, view: v, seloTitular: titularRisco() });
    expect(r).toMatchObject({ kind: "NINGUEM_ATIVO", tone: "wait", acoes: ["RECOLOCAR", "ESCOLHER"] });
    expect(r.texto).toBe("Nenhum suplente ativo agora. 2 pessoas saíram da lista.");
    const sem = motivoSemSuplente({ ...base, view: view({ mudancas: [mudanca("CANDIDACY_GONE", brt("09:10").toISOString())] }), seloTitular: titularRisco() });
    expect(sem.acoes).toEqual(["VER_SECAO"]);
  });

  it("5. ninguém escolhido, há candidatos", () => {
    const v = view({ canChoose: true, candidates: [{}, {}, {}] as never });
    const r = motivoSemSuplente({ ...base, view: v, seloTitular: titularRisco() });
    expect(r).toMatchObject({ kind: "SEM_SUPLENTE_COM_CANDIDATOS", acoes: ["ESCOLHER", "WHATSAPP_EMPRESA"] });
    expect(r.texto).toBe("Esta vaga não tem suplente. Se Maria faltar, não há quem chamar. 3 candidatos podem entrar na lista.");
  });

  it("6. ninguém escolhido e nenhum outro candidato", () => {
    const r = motivoSemSuplente({ ...base, view: view({ canChoose: true, candidates: [] }), seloTitular: titularRisco() });
    expect(r).toMatchObject({ kind: "SEM_SUPLENTE_SEM_CANDIDATOS", acoes: ["MAPA"] });
    expect(r.texto).toBe("Esta vaga não tem suplente e ninguém mais se candidatou.");
  });

  it("7. qualquer outro caso, ou lista ainda não carregada: 'Sem suplente agora.'", () => {
    expect(motivoSemSuplente({ ...base, view: view(), seloTitular: titularRisco() })).toMatchObject({ kind: "PADRAO", acoes: ["VER_SECAO"] });
    expect(motivoSemSuplente({ ...base, view: undefined, seloTitular: titularRisco() }).kind).toBe("PADRAO");
  });

  it("vaga sem titular: fala 'o titular', não um nome", () => {
    const r = motivoSemSuplente({ ...base, view: view({ canChoose: true, candidates: [{}] as never }), seloTitular: null });
    expect(r.texto).toContain("Se o titular faltar");
  });
});

describe("fluxo da vaga: dois suplentes chamados juntos", () => {
  const ate = brt("18:32").toISOString();
  const um = {
    offeredTo: { candidacyId: "c1", name: "João Lima", position: 1, expiresAt: ate },
  };
  const dois = { ...um, alsoOfferedTo: [{ name: "Carla Dias", position: 2, expiresAt: brt("18:35").toISOString() }] };
  const view = (openCall: unknown) => ({ enabled: true, openCall }) as unknown as VacancyReservesView;
  const selo = (openCall: unknown, position: number, candidacyId: string) =>
    seloDoSuplente({ position, status: "OFFERED", candidacyId }, { openCall: openCall as never });

  it("selo dos dois: cada um com o seu prazo; quem aceitar primeiro entra", () => {
    const frase = "Chamados juntos: quem aceitar primeiro até 18h35 entra no lugar.";
    expect(selo(dois, 1, "c1")).toMatchObject({ texto: "Chamado · até 18h32", detalhe: frase });
    expect(selo(dois, 2, "c2")).toMatchObject({ texto: "Chamado · até 18h35", detalhe: frase });
  });

  it.each([
    ["ausente", um],
    ["vazio", { ...um, alsoOfferedTo: [] }],
  ])("campo %s: as frases de hoje", (_nome, openCall) => {
    expect(selo(openCall, 1, "c1").detalhe).toBe("Se não aceitar até 18h32, chamamos o próximo.");
    expect(statusDoLugarVazio({ view: view(openCall), now: brt("18:20") })).toBe(
      "Há uma chamada aberta: João (suplente 1) tem até 18h32 para aceitar.",
    );
    expect(statusSemTitular({ view: view(openCall) })).toBe(
      "Chamando João (suplente 1) para ser o titular, até 18h32.",
    );
  });

  it("sem prazo na resposta: as frases saem sem hora", () => {
    const semPrazo = {
      offeredTo: { ...um.offeredTo, expiresAt: null },
      alsoOfferedTo: [{ name: "Carla Dias", position: 2, expiresAt: null }],
    };
    expect(selo(semPrazo, 1, "c1")).toMatchObject({
      texto: "Chamado agora",
      detalhe: "Chamados juntos: quem aceitar primeiro entra no lugar.",
    });
    expect(statusDoLugarVazio({ view: view(semPrazo), now: brt("18:20") })).toBe(
      "Há uma chamada aberta: chamamos João e Carla. Quem aceitar primeiro entra no lugar.",
    );
    expect(statusSemTitular({ view: view(semPrazo) })).toBe(
      "Chamamos João e Carla para ser o titular. Quem aceitar primeiro entra no lugar.",
    );
  });

  it("lugar vazio e vaga sem titular: os dois nomes e o prazo que vai mais longe", () => {
    expect(statusDoLugarVazio({ view: view(dois), now: brt("18:20") })).toBe(
      "Há uma chamada aberta: chamamos João e Carla. Quem aceitar primeiro até 18h35 entra no lugar.",
    );
    expect(statusSemTitular({ view: view(dois) })).toBe(
      "Chamamos João e Carla para ser o titular. Quem aceitar primeiro até 18h35 entra no lugar.",
    );
  });
});

describe("vaga congelada (ops.presence.paymentUnderReview)", () => {
  const congelada = (agora = "20:00") => {
    const base = comPresenca("SHIFT_ENDED_AWAITING_CONTRACTOR", {}, {}, agora);
    return { ...base, ops: { ...base.ops, presence: { ...base.ops.presence!, paymentUnderReview: true as const } } };
  };

  it("o selo diz Congelada, que o pagamento está parado, e leva à decisão", () => {
    const c = seloDoTitular(congelada());
    expect(c).toMatchObject({ kind: "A_CONFIRMAR", texto: "Congelada", icone: "⚠", tone: "alert" });
    expect(c.detalhe).toContain("ninguém disse se Maria foi. O pagamento está parado");
    expect(c.detalhe).not.toContain("Falta a empresa");
    expect(c.link?.href).toBe("/verificacao-servicos?job=job-1");
  });

  it("sem o campo, o selo é o de hoje", () => {
    const c = seloDoTitular(comPresenca("SHIFT_ENDED_AWAITING_CONTRACTOR", {}, {}, "20:00"));
    expect(c).toMatchObject({ kind: "A_CONFIRMAR", texto: "A confirmar", tone: "wait" });
    expect(c.detalhe).toContain("Falta a empresa dizer se Maria foi.");
  });
});
