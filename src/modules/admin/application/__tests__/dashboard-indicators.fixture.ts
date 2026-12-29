import { serviceDateBlockWithValid } from "./dashboard-service-date.fixture";

/** A resposta de `/admin/dashboard/indicators` como chega da API, para passar pelo Zod da borda. */
const ratio = (numerator: number, denominator: number) => ({
  numerator,
  denominator,
  value: denominator > 0 ? numerator / denominator : null,
});
const pair = <T,>(v: T) => ({ current: v, previous: v });
const paid = { vacancies: 4, cents: 65000, averageTicketCents: 16250, contractors: 2 };

export function indicatorsPayload(
  over: { valid?: object; freelancer?: object; conversionExtra?: object } = {},
) {
  const svc = serviceDateBlockWithValid();
  return {
    generatedAt: "2026-11-17T13:00:00.000Z",
    period: svc.period,
    billing: { current: paid, previous: paid, allTime: paid, change: null, appRevenueCents: pair(8740) },
    ticketByContractor: { rows: [], truncated: false },
    hiring: pair({
      vacanciesPerContractor: ratio(4, 2),
      revenuePerContractorCents: 32500,
      revenuePerContractorCheckCents: 32500,
      appRevenuePerContractorCents: 4370,
    }),
    recurrence: pair({ ...ratio(1, 2), recurring: 1 }),
    conversion: {
      contractor: pair(ratio(1, 3)),
      freelancer: {
        ...pair(over.freelancer ?? { registered: 10, released: ratio(0, 10), served: ratio(2, 10) }),
        ...over.conversionExtra,
      },
    },
    margin: pair({
      revenueCents: 8740,
      costCents: 170,
      marginCents: 8570,
      margin: ratio(8570, 8740),
      revenueLines: [],
      costLines: [],
      notMeasured: [],
    }),
    validVacancies: pair({ ...svc.valid!.current, ...over.valid }),
    cutoff: { at: "2026-11-17T13:00:00.000Z", applied: true, futureVacancies: 66, futurePaidVacancies: 12 },
  };
}
