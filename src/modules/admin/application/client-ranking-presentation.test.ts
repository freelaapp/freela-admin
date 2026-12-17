import { describe, expect, it } from "vitest";

import { PdfWriter } from "../infrastructure/engagement-pdf";

import type { ClientRanking, RankingRow } from "../infrastructure/client-report-api";
import {
  buildRankingReport,
  noShowsText,
  periodMissing,
  rankClients,
  rankingExplanations,
  unrankedNote,
} from "./client-ranking-presentation";

const row = (name: string, open: number, completed: number, over: Partial<RankingRow> = {}): RankingRow => ({
  id: name,
  name,
  city: "Campinas",
  uf: "SP",
  planCode: "FREE",
  planName: "Grátis",
  open,
  completed,
  efficiencyPct: open === 0 ? null : Math.round((completed / open) * 1000) / 10,
  noShows: 0,
  noShowPct: null,
  cancelledByClient: 0,
  freelancerCents: completed * 10000,
  feeCents: completed * 2000,
  ...over,
});

const ROWS = [
  row("Bruno", 10, 8), // 80
  row("Ana", 10, 8), // 80, empata com Bruno: nome
  row("Carla", 20, 16), // 80, mais concluídas: primeiro
  row("Dani", 2, 2), // 100%, mas só 2 vagas: sem posição
  row("Eva", 5, 5), // 100
  row("Zero", 0, 0), // sem conta
];
const names = (order: Parameters<typeof rankClients>[1], rows = ROWS) => rankClients(rows, order, 3).map((r) => `${r.position ?? "-"}:${r.row.name}`);

describe("ranking de clientes: ordem", () => {
  it("eficiência: empate por mais concluídas, depois nome; poucas vagas no fim, sem posição", () => {
    expect(names("efficiency")).toEqual(["1:Eva", "2:Carla", "3:Ana", "4:Bruno", "-:Dani", "-:Zero"]);
  });

  it("outras ordens: do maior para o menor, com o mesmo desempate, todos com posição", () => {
    expect(names("completed")).toEqual(["1:Carla", "2:Ana", "3:Bruno", "4:Eva", "5:Dani", "6:Zero"]);
    expect(names("open")).toEqual(["1:Carla", "2:Ana", "3:Bruno", "4:Eva", "5:Dani", "6:Zero"]);
    expect(names("paid")[0]).toBe("1:Carla");
    expect(names("fee")[0]).toBe("1:Carla");
    const f = [row("A", 5, 1, { noShows: 1 }), row("B", 5, 1, { noShows: 3 }), row("C", 5, 1, { noShows: 3, cancelledByClient: 4 })];
    expect(names("noShows", f)).toEqual(["1:B", "2:C", "3:A"]);
    expect(names("cancelled", f)).toEqual(["1:C", "2:A", "3:B"]);
  });

  it("não altera a lista de entrada", () => {
    const before = ROWS.map((r) => r.name);
    rankClients(ROWS, "efficiency", 3);
    expect(ROWS.map((r) => r.name)).toEqual(before);
  });

  it("aviso de quem ficou sem posição", () => {
    expect(unrankedNote(0, 3)).toBeNull();
    expect(unrankedNote(1, 3)).toBe("1 cliente fica no fim, sem posição, por ter menos de 3 vagas abertas no período. Com poucas vagas a eficiência engana.");
    expect(unrankedNote(2, 3)).toMatch(/^2 clientes ficam no fim/);
  });
});

describe("ranking de clientes: textos", () => {
  it("faltas com a porcentagem quando existe", () => {
    expect(noShowsText({ noShows: 3, noShowPct: 4.2 })).toBe("3 (4,2%)");
    expect(noShowsText({ noShows: 0, noShowPct: null })).toBe("0");
  });

  it("período personalizado espera as duas datas, na ordem certa", () => {
    expect(periodMissing("this_month", "", "")).toBeNull();
    expect(periodMissing("custom", "2026-12-01", "")).toMatch(/Preencha/);
    expect(periodMissing("custom", "2026-12-05", "2026-12-01")).toMatch(/igual ou depois/);
    expect(periodMissing("custom", "2026-12-01", "2026-12-05")).toBeNull();
  });

  it("cada conta tem texto e fonte, e cita o mínimo de vagas", () => {
    const all = rankingExplanations(3);
    expect(all.map((e) => e.title)).toEqual(["Vagas abertas", "Vagas concluídas", "Eficiência", "Faltas", "Canceladas pelo cliente", "Pago aos freelancers", "Taxa do Freela"]);
    for (const e of all) expect(e.what && e.source).toBeTruthy();
    expect(all[2].what).toContain("menos de 3 vagas abertas");
  });

  it("PDF: títulos, contas nos cartões e a tabela na ordem escolhida", () => {
    const data: ClientRanking = {
      generatedAt: "2026-12-17T12:00:00Z",
      period: { preset: "this_month", label: "Este mês", from: "2026-12-01", to: "2026-12-15" },
      minVacancies: 3,
      totals: { clients: 6, open: 47, completed: 39, efficiencyPct: 83, noShows: 0, cancelledByClient: 0, freelancerCents: 468000, feeCents: 93600 },
      rows: ROWS,
    };
    const r = buildRankingReport(data, "efficiency");
    expect(r.heading).toBe("Ranking de clientes · 01/12/2026 a 15/12/2026 · ordem: Eficiência");
    expect(r.cards?.find((c) => c.label === "Pago aos freelancers")?.value).toBe("R$ 4.680,00");
    expect(r.cards?.every((c) => c.note)).toBe(true);
    expect(r.table?.widths.reduce((a, b) => a + b, 0)).toBe(182);
    expect(r.table?.head).toHaveLength(r.table!.widths.length);
    expect(r.table?.rows[0].slice(0, 3)).toEqual(["1", "Eva", "Campinas/SP"]);
    expect(r.table?.rows[4][0]).toBe("-");
    expect(buildRankingReport(data, "completed").table?.rows[0][1]).toBe("Carla");
  });

  it("PDF: cada cabeçalho cabe na sua coluna, sem reticências, e o dinheiro também", () => {
    const { table } = buildRankingReport({
      generatedAt: "x",
      period: { preset: "this_month", label: "Este mês", from: "2026-12-01", to: "2026-12-15" },
      minVacancies: 3,
      totals: { clients: 0, open: 0, completed: 0, efficiencyPct: null, noShows: 0, cancelledByClient: 0, freelancerCents: 0, feeCents: 0 },
      rows: [],
    }, "efficiency");
    const w = new PdfWriter();
    w.doc.setFont("helvetica", "bold");
    table!.head.forEach((h, i) => expect(w.fit(h, table!.widths[i] - 2, 8.5)).toBe(h));
    w.doc.setFont("helvetica", "normal");
    expect(w.fit("12.468,00", table!.widths[9] - 2, 8.5)).toBe("12.468,00");
  });
});
