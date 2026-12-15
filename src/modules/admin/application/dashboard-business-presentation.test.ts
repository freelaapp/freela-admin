import { describe, expect, it } from "vitest";
import type { DashboardIndicators2 } from "../infrastructure/dashboard-api";
import {
  buildBillingCards,
  buildBusinessCards,
  businessIndicatorsSubtitle,
} from "./dashboard-business-presentation";
import { buildTotalCards } from "./dashboard-presentation";

const ratio = (numerator: number, denominator: number) => ({
  value: denominator ? numerator / denominator : null,
  numerator,
  denominator,
});
const paid = { vacancies: 4, cents: 65000, averageTicketCents: 16250, contractors: 2 };
const hiring = {
  vacanciesPerContractor: ratio(4, 2),
  revenuePerContractorCents: 32500,
  revenuePerContractorCheckCents: 32500,
  appRevenuePerContractorCents: 4370,
};
const margin = {
  revenueCents: 8740,
  costCents: 170,
  marginCents: 8570,
  margin: ratio(8570, 8740),
  revenueLines: [{ key: "fees", label: "Taxa", cents: 8740, detail: "4 pagamentos" }],
  costLines: [{ key: "pix", label: "Taxa Pix", cents: 170, detail: "2 × 85" }],
  notMeasured: ["repasse pago do caixa por inadimplência"],
};
const valid = {
  official: 5,
  cancelled: 1,
  valid: 4,
  completed: 4,
  notYetDone: 0,
  completedOfValid: ratio(4, 4),
};
const pair = <T,>(v: T) => ({ current: v, previous: v });

const indicators: DashboardIndicators2 = {
  generatedAt: "2026-11-25T15:00:00.000Z",
  period: {
    preset: "this_month",
    start: "2026-11-01T03:00:00.000Z",
    end: "2026-12-01T03:00:00.000Z",
    previousStart: "2026-10-01T03:00:00.000Z",
    previousEnd: "2026-11-01T03:00:00.000Z",
    label: "novembro/2026",
    previousLabel: "outubro/2026",
  },
  billing: {
    current: paid,
    previous: paid,
    allTime: { vacancies: 5, cents: 75000, averageTicketCents: 15000, contractors: 2 },
    change: null,
    appRevenueCents: pair(8740),
  },
  ticketByContractor: { rows: [], truncated: false },
  hiring: pair(hiring),
  recurrence: pair({ ...ratio(1, 2), recurring: 1 }),
  conversion: {
    contractor: pair(ratio(1, 3)),
    freelancer: pair({ registered: 10, released: ratio(6, 10), served: ratio(2, 10) }),
  },
  margin: pair(margin),
  validVacancies: pair(valid),
};

describe("indicadores de negócio", () => {
  const cards = buildBusinessCards(indicators);
  const byId = (id: string) => cards.find((c) => c.id === id)!;

  it("5 vagas, 1 cancelada, 4 concluídas = 4 de 4 (100%), e o card abre a lista das válidas", () => {
    const c = byId("B-VALID");
    expect(c.value).toBe("100,0%");
    expect(c.caption).toContain("4 de 4 vagas válidas");
    expect(c.listGroup).toBe("VALID");
    expect(c.details.calc).toContain("5 vagas oficiais − 1 cancelada = 4 válidas");
  });

  it("ticket, contratação média e receita média fecham a conta do Diego", () => {
    expect(byId("B-TICKET").value).toMatch(/162,50/);
    expect(byId("B-TICKET").opens).toBe("tickets");
    expect(byId("B-HIRING").value).toBe("2,0");
    const r = byId("B-REVENUE");
    expect(r.value).toMatch(/325,00/);
    expect(r.details.calc).toContain("Conferência");
  });

  it("margem bruta diz o que não é medido; conversão e recorrência marcam 'a confirmar'", () => {
    expect(byId("B-MARGIN").details.calc).toContain("NÃO medidos");
    expect(byId("B-MARGIN").value).toBe("98,1%");
    for (const id of ["B-CONV-CT", "B-CONV-FL", "B-RECURRENCE", "B-MARGIN"]) {
      expect(byId(id).details.source).toContain("a confirmar com o Diego");
    }
    expect(byId("B-CONV-FL").caption).toContain("10 cadastrados");
  });

  it("todo card tem a conta e a fonte", () => {
    for (const c of cards) {
      expect(c.details.calc.length).toBeGreaterThan(20);
      expect(c.details.source.length).toBeGreaterThan(20);
    }
  });
});

describe("API antiga (sem o bloco cutoff): textos de antes", () => {
  it("vaga que ainda vai acontecer aparece como antes, e o subtítulo não fala das futuras", () => {
    const cards = buildBusinessCards({
      ...indicators,
      validVacancies: pair({ ...valid, valid: 6, notYetDone: 2, completedOfValid: ratio(4, 6) }),
    });
    const c = cards.find((x) => x.id === "B-VALID")!;
    expect(c.caption).toBe("4 de 6 vagas válidas · 2 ainda vão acontecer");
    expect(c.details.calc).toContain("Vaga que ainda vai acontecer ou está em andamento");
    expect(c.listNote).toBeUndefined();
    expect(businessIndicatorsSubtitle(indicators)).not.toContain("já começou");
    expect(businessIndicatorsSubtitle(undefined)).toBe(businessIndicatorsSubtitle(indicators));
  });

  it("nenhum card fala em vaga que já começou", () => {
    for (const c of buildBusinessCards(indicators)) {
      expect(`${c.caption} ${c.details.calc} ${c.details.source}`).not.toContain("já começou");
    }
    const rc = buildBusinessCards(indicators).find((x) => x.id === "B-RECURRENCE")!;
    expect(rc.details.calc).toContain("até o fim de novembro/2026");
  });
});

describe("API nova (02/12/2026): só vagas cujo serviço já começou", () => {
  const dezembro: DashboardIndicators2 = {
    ...indicators,
    period: {
      ...indicators.period,
      start: "2026-12-01T03:00:00.000Z",
      end: "2027-01-01T03:00:00.000Z",
      previousStart: "2026-11-01T03:00:00.000Z",
      previousEnd: "2026-12-01T03:00:00.000Z",
      label: "dezembro/2026 (até agora)",
      previousLabel: "novembro/2026 (mês inteiro)",
    },
    validVacancies: {
      current: {
        official: 9,
        cancelled: 1,
        valid: 8,
        completed: 5,
        notYetDone: 3,
        completedOfValid: ratio(5, 8),
        futureExcluded: 38,
      },
      previous: { ...valid, futureExcluded: 0 },
    },
    cutoff: {
      at: "2026-12-02T15:00:00.000Z",
      applied: true,
      futureVacancies: 38,
      futurePaidVacancies: 12,
    },
  };
  const cards = buildBusinessCards(dezembro);
  const byId = (id: string) => cards.find((c) => c.id === id)!;

  it("concluídas sobre válidas: sem desfecho e futuras fora da conta, com a conta explicada", () => {
    const c = byId("B-VALID");
    expect(c.caption).toBe("5 de 8 vagas válidas · 3 ainda sem desfecho · 38 futuras fora da conta");
    // `notYetDone` também tem paga sem check-in, turno acabado e vaga aberta: não é só "em andamento".
    expect(c.caption).not.toContain("em andamento");
    expect(c.details.calc).toContain("9 vagas oficiais cujo serviço já começou − 1 cancelada = 8 válidas");
    expect(c.details.calc).toContain(
      "3 vagas já passaram da hora de início e ainda não têm desfecho: entram nas válidas e ainda não estão concluídas.",
    );
    expect(c.details.calc).toContain(
      "Entram nesse número: em andamento; turno acabou e falta encerrar; paga e o freelancer ainda sem check-in (na lista, “Pagas, aguardando o dia”); escolhida aguardando pagamento; ainda aberta, com ou sem candidato.",
    );
    expect(c.details.calc).not.toContain("vagas estão em andamento");
    expect(c.details.calc).toContain("38 vagas oficiais do período ainda não começaram e ficam fora da conta");
    expect(c.details.calc).not.toContain("ainda vai acontecer ou está em andamento");
    expect(c.meta).toContain("dezembro/2026 (até agora)");
    expect(c.listGroup).toBe("VALID");
    expect(c.listNote).toContain("Só as vagas cujo serviço já começou");
    expect(c.listNote).toContain("“Pagas, aguardando o dia” é a vaga paga cuja hora de início já passou");
  });

  it("singular: 1 sem desfecho, 1 futura e 1 vaga paga que ficou fora", () => {
    const one = buildBusinessCards({
      ...dezembro,
      validVacancies: {
        ...dezembro.validVacancies,
        current: { ...dezembro.validVacancies.current, notYetDone: 1, futureExcluded: 1 },
      },
      cutoff: { ...dezembro.cutoff!, futureVacancies: 1, futurePaidVacancies: 1 },
    });
    const c = one.find((x) => x.id === "B-VALID")!;
    expect(c.caption).toBe("5 de 8 vagas válidas · 1 ainda sem desfecho · 1 futura fora da conta");
    expect(c.details.calc).toContain(
      "1 vaga já passou da hora de início e ainda não tem desfecho: entra nas válidas e ainda não está concluída.",
    );
    expect(c.details.calc).toContain("1 vaga oficial do período ainda não começou e fica fora da conta");
    const t = one.find((x) => x.id === "B-TICKET")!;
    expect(t.details.calc).toContain("Ficou fora 1 vaga paga do período com serviço ainda por vir; ela entra");
    expect(t.details.calc).not.toContain("Ficaram fora 1 ");
  });

  it("sem nada sem desfecho nem futuro, a legenda fica só com as válidas", () => {
    const zero = buildBusinessCards({
      ...dezembro,
      validVacancies: {
        ...dezembro.validVacancies,
        current: { ...dezembro.validVacancies.current, notYetDone: 0, futureExcluded: 0 },
      },
      cutoff: { ...dezembro.cutoff!, futureVacancies: 0, futurePaidVacancies: 0 },
    });
    const c = zero.find((x) => x.id === "B-VALID")!;
    expect(c.caption).toBe("5 de 8 vagas válidas");
    expect(c.details.calc).not.toContain("sem desfecho");
    expect(c.details.calc).not.toContain("Entram nesse número");
    expect(c.details.calc).not.toContain("ainda não começ");
    expect(zero.find((x) => x.id === "B-TICKET")!.details.calc).not.toMatch(/Fic(ou|aram) fora/);
  });

  it("período já encerrado (corte não aplicado): turno acabado e não encerrado não vira 'em andamento'", () => {
    // "Ontem": cutoff presente com applied=false; o que sobra em `notYetDone` é turno acabado
    // esperando encerrar (SHIFT_ENDED_AWAITING_CLOSE), que na lista aparece como "Turno acabou, presença não confirmada".
    const ontem = buildBusinessCards({
      ...indicators,
      period: { ...indicators.period, preset: "yesterday", label: "ontem", previousLabel: "anteontem" },
      validVacancies: {
        current: { ...valid, official: 6, valid: 5, notYetDone: 1, completedOfValid: ratio(4, 5), futureExcluded: 0 },
        previous: { ...valid, futureExcluded: 0 },
      },
      cutoff: { at: "2026-12-02T15:00:00.000Z", applied: false, futureVacancies: 0, futurePaidVacancies: 0 },
    });
    const c = ontem.find((x) => x.id === "B-VALID")!;
    expect(c.caption).toBe("4 de 5 vagas válidas · 1 ainda sem desfecho");
    expect(c.caption).not.toContain("em andamento");
    expect(c.details.calc).toContain("1 vaga já passou da hora de início e ainda não tem desfecho");
    expect(c.details.calc).toContain("turno acabou e falta encerrar");
  });

  describe("API de 14/12: concluída sem depender da avaliação, não concluídas por motivo", () => {
    // Foto de produção de 14/12 (19h37), "Este mês": 119 de 176.
    const reasons = {
      awaitingAttendance: 19,
      inProgress: 4,
      notStarted: 2,
      noShow: 21,
      noFreelancer: 11,
      outOfPattern: 0,
    };
    const build = (over: Record<string, unknown> = {}) =>
      buildBusinessCards({
        ...dezembro,
        validVacancies: {
          ...dezembro.validVacancies,
          current: {
            official: 252,
            cancelled: 76,
            valid: 176,
            completed: 119,
            notYetDone: 25,
            completedOfValid: ratio(119, 176),
            futureExcluded: 46,
            completedAwaitingEvaluation: 3,
            notCompleted: reasons,
            ...over,
          },
        },
      }).find((c) => c.id === "B-VALID")!;

    it("legenda separa o turno acabado sem presença confirmada do que ainda está em curso", () => {
      expect(build().caption).toBe(
        "119 de 176 vagas válidas · 19 sem presença confirmada · 6 ainda sem desfecho · 46 futuras fora da conta",
      );
    });

    it("a conta diz o que é concluída, que a avaliação não entra, e abre as 57 não concluídas", () => {
      const c = build();
      expect(c.details.calc).toContain(
        "Concluída = a presença do freelancer foi confirmada (pela empresa no “Compareceu?”, pela régua automática ou pelo suporte) e o pagamento dele foi disparado (na loja que paga por fatura, o dinheiro chega a ele quando a fatura é paga). A avaliação da empresa não entra na conta",
      );
      expect(c.details.calc).toContain("252 vagas oficiais cujo serviço já começou − 76 canceladas = 176 válidas.");
      expect(c.details.calc).toContain("119 concluídas ÷ 176 válidas = ");
      expect(c.details.calc).toContain("Das 119 concluídas, 3 ainda não foram avaliadas pela empresa e contam igual.");
      expect(c.details.calc).toContain("As 57 válidas que não estão concluídas: 19 com o turno acabado e sem presença confirmada");
      expect(c.details.calc).toContain("21 faltas");
      expect(c.details.calc).toContain("11 sem freelancer");
      expect(c.details.calc).toContain("4 em andamento");
      expect(c.details.calc).toContain("2 já passaram da hora de início e ainda não começaram");
      expect(c.details.calc).not.toContain("fora do padrão");
      expect(c.details.calc).toContain("46 vagas oficiais do período ainda não começaram e ficam fora da conta");
      expect(c.details.source).toContain("confirmação de presença");
      expect(c.details.source).toContain("Regra de “concluída” pedida pelo Diego em 14/12/2026.");
      expect(c.details.source).not.toContain("ainda a confirmar");
      expect(c.listNote).toContain("A concluída que a empresa ainda não avaliou vem marcada");
    });

    it("as parcelas da conta somam as não concluídas", () => {
      const c = build();
      const parts = [...c.details.calc.matchAll(/(?:: |; )(\d+) (?:com o turno|faltas?|sem freelancer|em andamento|já pass)/g)]
        .map((m) => Number(m[1]));
      expect(parts.reduce((a, b) => a + b, 0)).toBe(176 - 119);
    });

    it("singular e sem nada pendente de avaliação", () => {
      const c = build({
        valid: 5,
        completed: 4,
        official: 5,
        cancelled: 0,
        completedOfValid: ratio(4, 5),
        completedAwaitingEvaluation: 0,
        futureExcluded: 0,
        notCompleted: { ...reasons, awaitingAttendance: 1, inProgress: 0, notStarted: 0, noShow: 0, noFreelancer: 0 },
      });
      expect(c.caption).toBe("4 de 5 vagas válidas · 1 sem presença confirmada");
      expect(c.details.calc).toContain("A válida que não está concluída: 1 com o turno acabado e sem presença confirmada");
      expect(c.details.calc).toContain("espera a empresa responder");
      expect(c.details.calc).not.toContain("ainda não foi avaliada");
    });
  });

  it("sem futureExcluded na vaga, usa o número do bloco cutoff", () => {
    const c = buildBusinessCards({
      ...dezembro,
      validVacancies: {
        ...dezembro.validVacancies,
        current: { ...dezembro.validVacancies.current, futureExcluded: undefined },
      },
    }).find((x) => x.id === "B-VALID")!;
    expect(c.caption).toContain("38 futuras fora da conta");
  });

  it("ticket diz quantas vagas pagas futuras ficaram fora e que o 'desde o início' também só conta as já começadas", () => {
    const t = byId("B-TICKET");
    expect(t.details.calc).toContain("4 vagas pagas com o serviço já começado em dezembro/2026 (até agora) =");
    expect(t.details.calc).toContain("Ficaram fora 12 vagas pagas do período com serviço ainda por vir; elas entram na conta na hora do serviço");
    expect(t.details.calc).toContain("Desde o início: R$");
    expect(t.details.calc).toContain("vagas cujo serviço já começou");
    expect(t.details.source).toContain("as que ainda vão acontecer ficam fora até a hora do serviço");
  });

  it("rótulo de dia ou de 7 dias vem pronto da API e fecha a frase sem tropeço", () => {
    const hoje = buildBusinessCards({
      ...dezembro,
      period: { ...dezembro.period, preset: "today", label: "hoje, até agora", previousLabel: "ontem" },
    });
    expect(hoje.find((x) => x.id === "B-TICKET")!.details.calc).toContain(
      "4 vagas pagas com o serviço já começado em hoje, até agora = R$",
    );
    expect(hoje.find((x) => x.id === "B-HIRING")!.details.calc).toContain(
      "4 vagas pagas com o serviço já começado em hoje, até agora ÷ 2 contratantes",
    );
    expect(hoje.find((x) => x.id === "B-VALID")!.meta).toBe("hoje, até agora · antes: 100,0% em ontem");
  });

  it("contratação, receita, margem e conversão do contratante só contam vagas já começadas", () => {
    expect(byId("B-HIRING").details.calc).toContain("com o serviço já começado");
    expect(byId("B-HIRING").details.source).toContain("só as vagas cujo serviço já começou");
    expect(byId("B-REVENUE").details.calc).toContain("Só entram as vagas cujo serviço já começou");
    expect(byId("B-REVENUE").details.source).toContain("só as vagas cujo serviço já começou");
    expect(byId("B-MARGIN").details.source).toContain("vagas cujo serviço já começou");
    expect(byId("B-MARGIN").details.source).toContain("mensalidades pagas no período, pela data do pagamento");
    const cc = byId("B-CONV-CT");
    expect(cc.caption).toBe("1 de 3 (33,3%) com vaga paga que já começou");
    expect(cc.details.calc).toContain("vaga paga cujo serviço já começou");
    expect(cc.details.calc).toContain("só pagou vaga que ainda vai acontecer passa a contar na hora do serviço");
    expect(byId("B-CONV-FL").details.source).toContain("o 1º serviço só conta depois de concluído");
  });

  it("recorrência: 'até agora' com o período em curso; 'até o fim de' com o período já encerrado", () => {
    expect(byId("B-RECURRENCE").details.calc).toContain("com alguma vaga paga até agora");
    expect(byId("B-RECURRENCE").details.calc).not.toContain("até o fim de");
    const passado = buildBusinessCards({
      ...indicators,
      cutoff: { at: "2026-12-02T15:00:00.000Z", applied: false, futureVacancies: 0, futurePaidVacancies: 0 },
    });
    const rc = passado.find((x) => x.id === "B-RECURRENCE")!;
    expect(rc.details.calc).toContain("até o fim de novembro/2026");
    expect(rc.details.calc).toContain("Só entram as vagas cujo serviço já começou");
  });

  it("subtítulo diz que só entram vagas que já começaram e que as futuras ficam fora", () => {
    const sub = businessIndicatorsSubtitle(dezembro);
    expect(sub).toContain("Só entram as vagas cujo serviço já começou (em andamento ou que já aconteceram)");
    expect(sub).toContain("as vagas que ainda vão acontecer ficam fora da conta até a hora do serviço");
    expect(sub).toContain("Ver a conta");
  });

  it("todo card tem a conta e a fonte, sem jargão", () => {
    for (const c of cards) {
      expect(c.details.calc.length).toBeGreaterThan(20);
      expect(c.details.source.length).toBeGreaterThan(20);
      expect(`${c.caption} ${c.details.calc} ${c.details.source}`).not.toMatch(/cutoff|corte|janela/i);
    }
  });
});

describe("API de 15/12/2026: dinheiro só de serviço concluído, a regra do Gestão de Time", () => {
  const novo: DashboardIndicators2 = {
    ...indicators,
    billing: {
      ...indicators.billing,
      notCompleted: {
        upcoming: { vacancies: 56, cents: 579663 },
        started: { vacancies: 1, cents: 27000 },
      },
    },
    cutoff: { at: "2026-12-15T15:00:00.000Z", applied: true, futureVacancies: 56, futurePaidVacancies: 56 },
  };
  const billing = buildBillingCards(novo);
  const cards = buildBusinessCards(novo);

  it("o faturamento vem separado do que foi pago e ainda não aconteceu", () => {
    expect(billing.map((c) => [c.title, c.value.replace(/\s/g, " ")])).toEqual([
      ["Faturamento", "R$ 650,00"],
      ["Já pago, ainda vai acontecer", "R$ 5.796,63"],
      ["Pago, sem serviço concluído", "R$ 270,00"],
    ]);
    expect(billing[0].caption).toContain("4 vagas concluídas");
    expect(billing[0].details.source).toContain("a mesma regra do Gestão de Time");
    expect(billing[1].caption).toBe("56 vagas com serviço por vir");
    expect(billing[2].details.calc).toContain("1 vaga do período que já passou da hora de início e ainda não tem");
  });

  it("os cards de dinheiro falam em vaga concluída e batem com o faturamento", () => {
    const byId = (id: string) => cards.find((c) => c.id === id)!;
    expect((byId("B-TICKET").caption ?? "").replace(/\s/g, " ")).toBe("R$ 650,00 em 4 vagas concluídas");
    expect(byId("B-HIRING").caption).toContain("4 vagas concluídas ÷ 2 contratantes");
    for (const id of ["B-TICKET", "B-HIRING", "B-REVENUE", "B-RECURRENCE"]) {
      expect(byId(id).details.source).toContain("só serviço concluído");
      expect(`${byId(id).details.calc} ${byId(id).details.source}`).not.toContain("já começ");
    }
    expect(byId("B-MARGIN").details.source).toContain("as mesmas do faturamento");
    // A conversão continua pela vaga que já começou: não é conta de dinheiro.
    expect(byId("B-CONV-CT").caption).toContain("com vaga paga que já começou");
    expect(businessIndicatorsSubtitle(novo)).toContain("só serviço concluído, pelo dia em que terminou");
  });

  it("API antiga (sem o bloco): nenhuma linha nova e os textos de antes", () => {
    expect(buildBillingCards(indicators)).toEqual([]);
    expect(buildBusinessCards(indicators)[0].caption).toContain("4 vagas pagas");
  });
});

describe("faturamento total (T3/T4)", () => {
  const base = { generatedAt: "x", totals: {}, indicators: {} } as never;
  it("com gmvCents o T3 é o que as empresas pagaram e o T4 a receita do app", () => {
    const cards = buildTotalCards({
      ...(base as object),
      totals: {
        platformRevenueCents: 1500000,
        gmvCents: 7000000,
        paidVacancies: 500,
        firstPaymentAt: "2026-06-10T15:00:00.000Z",
      },
    } as never);
    expect(cards.map((c) => c.id)).toEqual(["T1", "T2", "T3", "T4"]);
    expect(cards[2].value).toMatch(/70\.000,00/);
    expect(cards[2].meta).toContain("10/06/2026");
    expect(cards[3].value).toMatch(/15\.000,00/);
  });
  it("regra de 15/12: só serviço concluído, e o que ficou fora aparece com o valor", () => {
    const cards = buildTotalCards({
      ...(base as object),
      totals: {
        platformRevenueCents: 1500000,
        gmvCents: 7000000,
        gmvUpcomingCents: 579663,
        gmvNotCompletedCents: 276565,
        paidVacancies: 450,
      },
    } as never);
    const calc = cards[2].details.calc.replace(/\s/g, " ");
    expect(calc).toContain("por 450 vagas com serviço concluído, desde o início");
    expect(calc).toContain("R$ 5.796,63 já pagos de vagas que ainda vão acontecer");
    expect(calc).toContain("R$ 2.765,65 pagos de vagas sem serviço concluído");
    expect(cards[3].details.calc).toContain("as mesmas do faturamento");
  });
  it("API antiga (sem gmvCents) segue como era: só T3 com a receita", () => {
    const cards = buildTotalCards({ ...(base as object), totals: { platformRevenueCents: 1500000 } } as never);
    expect(cards.map((c) => c.id)).toEqual(["T1", "T2", "T3"]);
  });
});
