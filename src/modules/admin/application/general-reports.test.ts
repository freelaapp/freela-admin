import { describe, expect, it } from "vitest";
import type { AdminMetrics, ContractorItem, ProviderItem } from "../infrastructure/admin-api";
import { buildGeneralReport } from "./general-reports";

const provider = (over: Partial<ProviderItem>) =>
  ({ id: "p", name: "Pessoa", jobTitle: "Cumim", city: "Osasco", trabalhos: 0, score: 100, ...over }) as ProviderItem;
const company = (over: Partial<ContractorItem>) =>
  ({ id: "c", companyName: "Empresa", contactName: "Contato", city: "Osasco", jobs: 0, ticketMedio: 0, ...over }) as ContractorItem;
const metrics = {
  totalFreelancers: 10, totalCompanies: 4, openVacancies: 2, closedVacancies: 5, cancelledVacancies: 3,
  completedJobs: 6, cancelledJobs: 1, totalUsers: 14, totalRevenue: 12345,
} as AdminMetrics;

describe("relatórios gerais", () => {
  it("sem os dados carregados não há relatório (nem PDF vazio)", () => {
    expect(buildGeneralReport("overview", {})).toBeNull();
    expect(buildGeneralReport("freelancers", { metrics })).toBeNull();
    expect(buildGeneralReport("cidades", { providers: [] })).toBeNull();
  });

  it("freelancers: 50 maiores por trabalhos, com texto no lugar do que falta", () => {
    const providers = Array.from({ length: 60 }, (_, i) => provider({ name: `P${i}`, trabalhos: i }));
    providers.push(provider({ name: null, jobTitle: null, city: null, trabalhos: 99 }));
    const rows = buildGeneralReport("freelancers", { providers })!.table!.rows;
    expect(rows).toHaveLength(50);
    expect(rows[0]).toEqual(["Sem nome", "N/A", "N/A", "99", "100"]);
    expect(rows[1][0]).toBe("P59");
  });

  it("empresas: todas, por jobs, com ticket em reais", () => {
    const contractors = [company({ jobs: 1 }), company({ companyName: null, jobs: 7, ticketMedio: 15050 })];
    expect(buildGeneralReport("empresas", { contractors })!.table!.rows).toEqual([
      ["Contato", "Osasco", "7", "R$ 150.50"],
      ["Empresa", "Osasco", "1", "N/A"],
    ]);
  });

  it("cidades e cargos contam cada cadastro uma vez", () => {
    const providers = [provider({}), provider({ city: "Campinas" }), provider({ jobTitle: null })];
    const contractors = [company({}), company({ city: "" })];
    expect(buildGeneralReport("cidades", { providers, contractors })!.table!.rows).toEqual([
      ["Osasco", "2", "1"],
      ["Campinas", "1", "0"],
      ["N/A", "0", "1"],
    ]);
    expect(buildGeneralReport("cargos", { providers })!.table!.rows).toEqual([["Cumim", "2"], ["N/A", "1"]]);
  });

  it("cancelamentos: taxa sobre abertas + fechadas + canceladas, com a conta ao lado", () => {
    const rate = buildGeneralReport("cancelamentos", { metrics })!.cards![2];
    expect(rate.value).toBe("30.0%");
    expect(rate.note).toBe("canceladas ÷ (abertas + fechadas + canceladas)");
  });
});
