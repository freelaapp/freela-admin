import type { ClientReport } from "../infrastructure/client-report-api";

/** O exemplo do layout do relatório (42 abertas, 36 concluídas), com nomes inventados. */
export const REPORT_FIXTURE: ClientReport = {
  generatedAt: "2026-12-15T13:00:00.000Z",
  client: { id: "c1", name: "Padaria do João", city: "Campinas", uf: "SP", planCode: "FREE", planName: "Grátis" },
  period: {
    preset: "this_month",
    label: "Este mês",
    from: "2026-12-01",
    to: "2026-12-15",
    previous: { from: "2026-11-01", to: "2026-11-15" },
  },
  settings: { efficiencyGoalPct: 80, noShowLimitPct: 3, weekDays: 3, habitualWeeks: 2 },
  totals: {
    open: 42,
    completed: 36,
    freelancerCents: 468000,
    feeCents: 93600,
    efficiencyPct: 85.7,
    ticketCents: 13000,
    feePerVacancyCents: 2600,
  },
  previous: {
    open: 37,
    completed: 33,
    freelancerCents: 417900,
    feeCents: 86700,
    efficiencyPct: 89.2,
    ticketCents: 12664,
    feePerVacancyCents: 2627,
  },
  changes: {
    freelancerCents: { kind: "PERCENT", value: 12 },
    feeCents: { kind: "PERCENT", value: 8 },
    ticketCents: { kind: "PERCENT", value: 3 },
    open: { kind: "COUNT", value: 5 },
    completed: { kind: "COUNT", value: 3 },
    efficiencyPct: { kind: "POINTS", value: -3.5 },
  },
  estimatedCount: 0,
  notCompleted: {
    count: 6,
    parts: [
      { key: "NO_SHOW", count: 4, text: "4 faltas de freelancer" },
      { key: "CLIENT_CANCELLED", count: 2, text: "2 cancelamentos feitos pelo cliente" },
    ],
  },
  profiles: [
    { name: "Garçom", count: 36, pct: 86, barPct: 100 },
    { name: "Barman", count: 6, pct: 14, barPct: 16.7 },
  ],
  noShows: {
    count: 4,
    ratePct: 9.5,
    covered: 1,
    reasons: [
      { key: "LATE_WITHDRAWAL", name: "Desistiu em cima da hora", count: 3, barPct: 100 },
      { key: "NO_DATA", name: "Sem dado", count: 1, barPct: 33.3 },
    ],
  },
  ratings: { store: { average: 4.6, count: 18 }, freelancers: { average: null, count: 0 } },
  occurrences: {
    rows: [{ name: "Ana Souza", weeks: 3, overtime: null, status: "HABITUAL" }],
    more: 0,
  },
  observations: [
    "1 freelancer atuou 3 ou mais dias por semana em 3 semanas do período. Vale rever a escala.",
    "Taxa de faltas de 9,5%, acima do limite de 3%.",
    "Eficiência de 85,7%, acima da meta de 80%.",
  ],
};
