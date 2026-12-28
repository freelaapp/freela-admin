import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn() }),
}));

import {
  DashboardUnavailableError,
  getAdminDashboard,
  getDashboardIndicators,
  getVacancyStages,
  hasShiftEndedStage,
  visibleStageKeys,
} from "./dashboard-api";
import {
  serviceDateBlock,
  serviceDateBlockWithValid,
} from "../application/__tests__/dashboard-service-date.fixture";

const ratio = (numerator: number, denominator: number) => ({
  value: denominator ? numerator / denominator : null,
  numerator,
  denominator,
});

const fullPayload = {
  generatedAt: "2026-11-17T13:00:00.000Z",
  period: {
    preset: "this_month",
    start: "2026-11-01T03:00:00.000Z",
    end: "2026-11-17T13:00:00.000Z",
    previousStart: "2026-10-01T03:00:00.000Z",
    previousEnd: "2026-10-17T13:00:00.000Z",
    label: "novembro/2026 até agora",
    previousLabel: "01/10/2026 a 17/10/2026, até a mesma hora",
  },
  exclusions: { excludedAccounts: 1, qaServiceType: "teste" },
  totals: { freelancers: 1200, contractors: 85, platformRevenueCents: 1234567 },
  indicators: {
    freelancerSignups: { current: 37, previous: 20, change: { absolute: 17, percent: 85 } },
    contractorActivation: { current: ratio(12, 37), previous: ratio(0, 0), change: null },
  },
  topContractors: [],
};

function notFound() {
  return new AxiosError("Not Found", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 404,
    statusText: "Not Found",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getAdminDashboard", () => {
  it("manda o período e só manda from/to no personalizado", async () => {
    get.mockResolvedValue({ data: { data: fullPayload } });
    await getAdminDashboard({ period: "7d", from: "2026-11-01", to: "2026-11-10" });
    expect(get).toHaveBeenCalledWith("/dashboard", { params: { period: "7d" } });

    await getAdminDashboard({ period: "custom", from: "2026-11-01", to: "2026-11-10" });
    expect(get).toHaveBeenLastCalledWith("/dashboard", {
      params: { period: "custom", from: "2026-11-01", to: "2026-11-10" },
    });
  });

  it("indicador ausente vira undefined e não derruba os outros", async () => {
    get.mockResolvedValue({ data: { data: fullPayload } });
    const out = await getAdminDashboard({});
    expect(out.indicators.freelancerSignups?.current).toBe(37);
    expect(out.indicators.contractorActivation?.current.value).toBeCloseTo(12 / 37);
    expect(out.indicators.contractorActivation?.previous.value).toBeNull();
    expect(out.indicators.platformRating).toBeUndefined();
    expect(out.totals.platformRevenueCents).toBe(1234567);
  });

  it("destino das vagas e faltas: lê os blocos; categoria desconhecida não quebra e falta vira 0", async () => {
    const summary = (total: number) => ({
      total,
      official: total,
      fake: 0,
      test: 0,
      byOutcome: { COMPLETED: total, CATEGORIA_NOVA: 3 },
      officialCandidates: 0,
    });
    const noShow = {
      occurrences: 2,
      people: 2,
      vacancies: 1,
      noWarning: 1,
      lateWithdrawal: 1,
      contested: 0,
      warnedWithdrawals: 0,
      notConfirmed: 0,
    };
    get.mockResolvedValue({
      data: {
        data: {
          ...fullPayload,
          vacancyOutcomes: {
            quickCancelMinutes: 60,
            current: summary(5),
            previous: summary(2),
            previousRule: { vacanciesCreated: 6, endedWithoutProvider: 1 },
          },
          noShows: {
            current: noShow,
            previous: noShow,
            change: { absolute: 0, percent: 0 },
          },
        },
      },
    });
    const out = await getAdminDashboard({});
    expect(out.vacancyOutcomes?.current.byOutcome.COMPLETED).toBe(5);
    expect(out.vacancyOutcomes?.current.byOutcome.FAKE_QUICK).toBe(0);
    expect(out.vacancyOutcomes?.current.byOutcome).not.toHaveProperty(
      "CATEGORIA_NOVA",
    );
    expect(out.noShows?.current.occurrences).toBe(2);
  });

  it("API de antes de 18/11 (sem os blocos novos): ficam undefined", async () => {
    get.mockResolvedValue({ data: { data: fullPayload } });
    const out = await getAdminDashboard({});
    expect(out.vacancyOutcomes).toBeUndefined();
    expect(out.noShows).toBeUndefined();
  });

  it("vagas pela data do serviço: lê o bloco (grupos, falsas, cobertas, média, destino)", async () => {
    get.mockResolvedValue({
      data: { data: { ...fullPayload, vacanciesByServiceDate: serviceDateBlock() } },
    });
    const out = await getAdminDashboard({});
    const block = out.vacanciesByServiceDate!;
    expect(block.total.current).toBe(10);
    expect(block.groups.map((g) => g.key)).toEqual([
      "COMPLETED",
      "NO_SHOW",
      "NO_FREELANCER",
      "CANCELLED",
      "HAPPENING_OR_CLOSING",
      "UPCOMING",
      "OUT_OF_PATTERN",
    ]);
    expect(block.groups[1].change).toBeNull();
    expect(block.groups[0].shareOfTotal?.current.value).toBeCloseTo(0.6);
    expect(block.coveredNoShows?.current).toBe(2);
    expect(block.candidatesPerVacancy?.current.value).toBeCloseTo(16.8);
    expect(block.fake.current).toBe(3);
    expect(block.byOutcome.current.FAKE_QUICK).toBe(2);
    // Os campos antigos seguem como estavam.
    expect(out.indicators.freelancerSignups?.current).toBe(37);
  });

  it("API sem o bloco novo ou com o bloco malformado: undefined, resto intacto", async () => {
    get.mockResolvedValue({ data: { data: fullPayload } });
    expect((await getAdminDashboard({})).vacanciesByServiceDate).toBeUndefined();
    get.mockResolvedValue({
      data: { data: { ...fullPayload, vacanciesByServiceDate: { base: "SERVICE_DATE", total: "dez" } } },
    });
    const out = await getAdminDashboard({});
    expect(out.vacanciesByServiceDate).toBeUndefined();
    expect(out.indicators.freelancerSignups?.current).toBe(37);
  });

  it("bloco novo: cobertas e média ausentes não derrubam o bloco; categoria nova vira 0", async () => {
    const block = serviceDateBlock() as unknown as Record<string, unknown>;
    delete block.coveredNoShows;
    delete block.candidatesPerVacancy;
    (block.byOutcome as { current: Record<string, number> }).current.BRAND_NEW = 4;
    get.mockResolvedValue({ data: { data: { ...fullPayload, vacanciesByServiceDate: block } } });
    const out = await getAdminDashboard({});
    expect(out.vacanciesByServiceDate?.coveredNoShows).toBeUndefined();
    expect(out.vacanciesByServiceDate?.candidatesPerVacancy).toBeUndefined();
    expect(out.vacanciesByServiceDate?.byOutcome.current).not.toHaveProperty("BRAND_NEW");
    expect(out.vacanciesByServiceDate?.total.current).toBe(10);
  });

  it("bloco novo: change ausente em total, falsas, teste e cobertas não descarta o bloco", async () => {
    const block = serviceDateBlock() as unknown as Record<string, Record<string, unknown>>;
    for (const key of ["total", "fake", "test", "coveredNoShows"]) delete block[key].change;
    get.mockResolvedValue({ data: { data: { ...fullPayload, vacanciesByServiceDate: block } } });
    const out = await getAdminDashboard({});
    expect(out.vacanciesByServiceDate).toBeDefined();
    expect(out.vacanciesByServiceDate?.total.change).toBeNull();
    expect(out.vacanciesByServiceDate?.fake.change).toBeNull();
    expect(out.vacanciesByServiceDate?.test.change).toBeNull();
    expect(out.vacanciesByServiceDate?.coveredNoShows?.change).toBeNull();
    expect(out.vacanciesByServiceDate?.total.current).toBe(10);
  });

  it("conta das válidas (28/12): lê os campos, guarda o null dos grupos sem porcentagem", async () => {
    get.mockResolvedValue({
      data: { data: { ...fullPayload, vacanciesByServiceDate: serviceDateBlockWithValid() } },
    });
    const block = (await getAdminDashboard({})).vacanciesByServiceDate!;
    expect(block.valid?.current).toMatchObject({ official: 11, cancelled: 1, valid: 10, futureExcluded: 4 });
    expect(block.valid?.previous.valid).toBe(8);
    expect(block.startedByOutcome?.current.NO_FREELANCER).toBe(1);
    const group = (key: string) => block.groups.find((g) => g.key === key)!;
    expect(group("NO_FREELANCER").inValid).toEqual({ current: 1, previous: 2 });
    expect(group("NO_FREELANCER").shareOfValid?.current).toEqual({ value: 0.1, numerator: 1, denominator: 10 });
    expect(group("CANCELLED").shareOfValid).toBeNull();
    expect(group("UPCOMING").shareOfValid).toBeNull();
  });

  it("conta das válidas ausente (API antiga) ou malformada: undefined, e o bloco segue", async () => {
    get.mockResolvedValue({ data: { data: { ...fullPayload, vacanciesByServiceDate: serviceDateBlock() } } });
    const old = (await getAdminDashboard({})).vacanciesByServiceDate!;
    expect(old.valid).toBeUndefined();
    expect(old.groups[0].shareOfValid).toBeUndefined();

    const broken = { ...serviceDateBlockWithValid(), valid: { current: "dez" } };
    get.mockResolvedValue({ data: { data: { ...fullPayload, vacanciesByServiceDate: broken } } });
    const out = (await getAdminDashboard({})).vacanciesByServiceDate!;
    expect(out.valid).toBeUndefined();
    expect(out.total.current).toBe(15);
  });

  it("indicador malformado vira undefined; o resto continua", async () => {
    get.mockResolvedValue({
      data: {
        data: {
          ...fullPayload,
          indicators: { ...fullPayload.indicators, vacanciesCreated: { current: "dez" } },
        },
      },
    });
    const out = await getAdminDashboard({});
    expect(out.indicators.vacanciesCreated).toBeUndefined();
    expect(out.indicators.freelancerSignups?.current).toBe(37);
  });

  it("404 (API sem a rota nova) vira DashboardUnavailableError", async () => {
    get.mockRejectedValue(notFound());
    await expect(getAdminDashboard({})).rejects.toBeInstanceOf(DashboardUnavailableError);
  });

  it("outro erro passa adiante como está", async () => {
    const boom = new Error("rede");
    get.mockRejectedValue(boom);
    await expect(getAdminDashboard({})).rejects.toBe(boom);
  });
});

describe("getVacancyStages", () => {
  it("lê as etapas; etapa ausente vira undefined", async () => {
    get.mockResolvedValue({
      data: {
        data: {
          generatedAt: "2026-11-17T13:00:00.000Z",
          scope: "today",
          dayStart: "2026-11-17T03:00:00.000Z",
          dayEnd: "2026-11-18T03:00:00.000Z",
          stages: { S1: { count: 2, alerts: 1, vacancies: [], truncated: false } },
        },
      },
    });
    const out = await getVacancyStages("today");
    expect(get).toHaveBeenCalledWith("/dashboard/vacancy-stages", { params: { scope: "today" } });
    expect(out.stages.S1?.count).toBe(2);
    expect(out.stages.S2).toBeUndefined();
  });

  it("404 vira DashboardUnavailableError", async () => {
    get.mockRejectedValue(notFound());
    await expect(getVacancyStages("upcoming")).rejects.toBeInstanceOf(DashboardUnavailableError);
  });

  // Lote de 01/12, item 1: com a chave da API vem o S6E (turno acabado e presença sem decisão); o S6
  // fica com o turno correndo e o compareceu ainda aberto (revisão ADMIN-1, API `b6059ac5`).
  it("S6E na resposta: lido, e o card dele entra logo depois do S6", async () => {
    const etapa = (count: number) => ({ count, alerts: 0, vacancies: [], truncated: false });
    get.mockResolvedValue({
      data: {
        data: {
          generatedAt: "2026-11-17T13:00:00.000Z",
          scope: "today",
          dayStart: "2026-11-17T03:00:00.000Z",
          dayEnd: "2026-11-18T03:00:00.000Z",
          stages: { S1: etapa(5), S6: etapa(3), S6E: etapa(2), S7: etapa(1) },
        },
      },
    });
    const out = await getVacancyStages("today");
    expect(out.stages.S6E?.count).toBe(2);
    expect(hasShiftEndedStage(out.stages)).toBe(true);
    expect(visibleStageKeys(out.stages)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S6E", "S7"]);
  });

  it("sem S6E (chave desligada): os 7 cards de sempre", () => {
    const stages = { S6: { count: 5, alerts: 0, vacancies: [], truncated: false } };
    expect(hasShiftEndedStage(stages)).toBe(false);
    expect(visibleStageKeys(stages)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7"]);
  });
});

describe("getDashboardIndicators: só vagas cujo serviço já começou (02/12/2026)", () => {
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
    revenueLines: [],
    costLines: [],
    notMeasured: [],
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
  const oldPayload = {
    generatedAt: "2026-12-02T15:00:00.000Z",
    period: {
      preset: "this_month",
      start: "2026-12-01T03:00:00.000Z",
      end: "2027-01-01T03:00:00.000Z",
      previousStart: "2026-11-01T03:00:00.000Z",
      previousEnd: "2026-12-01T03:00:00.000Z",
      label: "dezembro/2026 (mês inteiro)",
      previousLabel: "novembro/2026 (mês inteiro)",
    },
    billing: {
      current: paid,
      previous: paid,
      allTime: paid,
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

  it("API antiga (sem cutoff nem futureExcluded) segue funcionando", async () => {
    get.mockResolvedValue({ data: { data: oldPayload } });
    const out = await getDashboardIndicators({ period: "this_month" });
    expect(out.cutoff).toBeUndefined();
    expect(out.validVacancies.current.futureExcluded).toBeUndefined();
    expect(out.billing.current.vacancies).toBe(4);
  });

  it("API nova: guarda o bloco cutoff e as vagas futuras fora da conta", async () => {
    get.mockResolvedValue({
      data: {
        data: {
          ...oldPayload,
          period: { ...oldPayload.period, label: "dezembro/2026 (até agora)" },
          validVacancies: {
            current: { ...valid, futureExcluded: 38 },
            previous: { ...valid, futureExcluded: 0 },
          },
          cutoff: {
            at: "2026-12-02T15:00:00.000Z",
            applied: true,
            futureVacancies: 38,
            futurePaidVacancies: 12,
          },
        },
      },
    });
    const out = await getDashboardIndicators({ period: "this_month" });
    expect(out.cutoff).toEqual({
      at: "2026-12-02T15:00:00.000Z",
      applied: true,
      futureVacancies: 38,
      futurePaidVacancies: 12,
    });
    expect(out.validVacancies.current.futureExcluded).toBe(38);
    expect(out.validVacancies.previous.futureExcluded).toBe(0);
    expect(out.period.label).toBe("dezembro/2026 (até agora)");
  });

  it("API de 14/12: guarda as não concluídas por motivo e as concluídas sem avaliação", async () => {
    const reasons = {
      awaitingAttendance: 19,
      inProgress: 4,
      notStarted: 2,
      noShow: 21,
      noFreelancer: 11,
      outOfPattern: 0,
    };
    get.mockResolvedValue({
      data: {
        data: {
          ...oldPayload,
          validVacancies: pair({ ...valid, completedAwaitingEvaluation: 3, notCompleted: reasons }),
        },
      },
    });
    const out = await getDashboardIndicators({ period: "this_month" });
    expect(out.validVacancies.current.notCompleted).toEqual(reasons);
    expect(out.validVacancies.current.completedAwaitingEvaluation).toBe(3);
  });

  it("API antiga não manda os motivos; malformado vira undefined sem derrubar o card", async () => {
    get.mockResolvedValue({ data: { data: oldPayload } });
    const old = await getDashboardIndicators({});
    expect(old.validVacancies.current.notCompleted).toBeUndefined();
    expect(old.validVacancies.current.completedAwaitingEvaluation).toBeUndefined();

    get.mockResolvedValue({
      data: {
        data: {
          ...oldPayload,
          validVacancies: pair({ ...valid, completedAwaitingEvaluation: "x", notCompleted: { noShow: "y" } }),
        },
      },
    });
    const bad = await getDashboardIndicators({});
    expect(bad.validVacancies.current.notCompleted).toBeUndefined();
    expect(bad.validVacancies.current.completedAwaitingEvaluation).toBeUndefined();
    expect(bad.validVacancies.current.completed).toBe(4);
  });

  it("bloco cutoff malformado vira undefined e não derruba os indicadores", async () => {
    get.mockResolvedValue({
      data: {
        data: {
          ...oldPayload,
          validVacancies: pair({ ...valid, futureExcluded: "muitas" }),
          cutoff: { applied: "sim" },
        },
      },
    });
    const out = await getDashboardIndicators({});
    expect(out.cutoff).toBeUndefined();
    expect(out.validVacancies.current.futureExcluded).toBeUndefined();
    expect(out.validVacancies.current.valid).toBe(4);
  });

  it("contagem malformada dentro do cutoff vira 0 e o bloco continua", async () => {
    get.mockResolvedValue({
      data: {
        data: {
          ...oldPayload,
          cutoff: { at: "2026-12-02T15:00:00.000Z", applied: true, futureVacancies: null },
        },
      },
    });
    const out = await getDashboardIndicators({});
    expect(out.cutoff).toEqual({
      at: "2026-12-02T15:00:00.000Z",
      applied: true,
      futureVacancies: 0,
      futurePaidVacancies: 0,
    });
  });
});
