import { describe, expect, it } from "vitest";
import type { DashboardIndicators2 } from "../infrastructure/dashboard-api";
import { buildBusinessCards } from "./dashboard-business-presentation";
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
  it("API antiga (sem gmvCents) segue como era: só T3 com a receita", () => {
    const cards = buildTotalCards({ ...(base as object), totals: { platformRevenueCents: 1500000 } } as never);
    expect(cards.map((c) => c.id)).toEqual(["T1", "T2", "T3"]);
  });
});
