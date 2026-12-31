import { describe, expect, it } from "vitest";
import type { AdminMetrics, ContractorItem } from "../infrastructure/admin-api";
import type { FreelancersReport } from "../infrastructure/admin-lists-api";
import { buildGeneralReport } from "./general-reports";

const company = (over: Partial<ContractorItem>) =>
  ({ id: "c", companyName: "Empresa", contactName: "Contato", city: "Osasco", jobs: 0, ticketMedio: 0, ...over }) as ContractorItem;
// 17h32 UTC = 14h32 em Brasília.
const computedAt = "2026-12-29T17:32:00.000Z";
const top: FreelancersReport = {
  by: "top",
  computedAt,
  rows: [
    { providerId: "p1", name: "Ana", city: "Osasco", uf: "SP", completedJobs: 9, averageRating: 4.75 },
    { providerId: "p2", name: null, city: null, uf: null, completedJobs: 3, averageRating: null },
  ],
};
const city: FreelancersReport = {
  by: "city",
  computedAt,
  total: 1503,
  rows: [
    { city: "São Paulo", uf: "SP", count: 1500 },
    { city: null, uf: null, count: 3 },
  ],
};
const service: FreelancersReport = {
  by: "service",
  computedAt,
  total: 1200,
  rows: [{ service: "garcom", count: 1100 }, { service: "cumim", count: 300 }],
};
const metrics = {
  totalFreelancers: 10, totalCompanies: 4, openVacancies: 2, closedVacancies: 5, cancelledVacancies: 3,
  completedJobs: 6, cancelledJobs: 1, totalUsers: 14, totalRevenue: 12345,
} as AdminMetrics;

describe("relatórios gerais", () => {
  it("sem os dados carregados não há relatório (nem PDF vazio)", () => {
    expect(buildGeneralReport("overview", {})).toBeNull();
    expect(buildGeneralReport("freelancers", { metrics })).toBeNull();
    expect(buildGeneralReport("cidades", { freelancers: city })).toBeNull();
    // Resposta de outro relatório (troca de cartão) não serve.
    expect(buildGeneralReport("freelancers", { freelancers: city })).toBeNull();
  });

  it("freelancers: as linhas da API, com nota média e a hora da conta", () => {
    const report = buildGeneralReport("freelancers", { freelancers: top })!;
    expect(report.table!.head).toEqual(["Freelancer", "Cidade", "Trabalhos", "Nota"]);
    expect(report.table!.rows).toEqual([
      ["Ana", "Osasco", "9", "4,8"],
      ["Sem nome", "N/A", "3", "N/A"],
    ]);
    expect(report.table!.widths.reduce((a, b) => a + b)).toBe(182);
    expect(report.notes).toEqual([
      "Estes números agora contam a base inteira. Antes contavam só os 500 cadastros mais novos.",
      "Conta serviços feitos na base inteira, não só os cadastros novos. Fonte: candidaturas aceitas com serviço feito (só Bares & Restaurantes), contado às 14h32.",
    ]);
  });

  it("empresas: todas, por jobs, com ticket em reais", () => {
    const contractors = [company({ jobs: 1 }), company({ companyName: null, jobs: 7, ticketMedio: 15050 })];
    expect(buildGeneralReport("empresas", { contractors })!.table!.rows).toEqual([
      ["Contato", "Osasco", "7", "R$ 150,50"],
      ["Empresa", "Osasco", "1", "N/A"],
    ]);
  });

  it("cidades: junta a cidade da API com a da empresa sem ligar para acento e caixa", () => {
    const contractors = [company({ city: "sao paulo " }), company({ city: "Campinas" }), company({ city: "" })];
    const report = buildGeneralReport("cidades", { freelancers: city, contractors })!;
    expect(report.table!.rows).toEqual([
      ["São Paulo", "1.500", "1"],
      ["N/A", "3", "1"],
      ["Campinas", "0", "1"],
    ]);
    expect(report.notes).toContain(
      "Conta quem está ativo na conta e no perfil. Fonte: cadastro de freelancers, contado às 14h32. Ao todo: 1.503 freelancers.",
    );
  });

  it("cargos: nome do catálogo e o aviso de que a soma passa do total", () => {
    const report = buildGeneralReport("cargos", {
      freelancers: service,
      serviceName: (slug) => (slug === "garcom" ? "Garçom" : "Cumim"),
    })!;
    expect(report.table!.rows).toEqual([["Garçom", "1.100"], ["Cumim", "300"]]);
    expect(report.notes).toContain(
      "Quem tem dois cargos conta nas duas linhas: a soma das linhas passa do total de freelancers.",
    );
  });

  it("cancelamentos: taxa sobre abertas + fechadas + canceladas, com a conta ao lado", () => {
    const rate = buildGeneralReport("cancelamentos", { metrics })!.cards![2];
    expect(rate.value).toBe("30,0%");
    expect(rate.note).toBe("canceladas ÷ (abertas + fechadas + canceladas)");
  });
});
