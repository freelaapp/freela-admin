import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_CASE_FILTERS,
  activeFilterCount,
  bandGroups,
  countsSummary,
  dayLabel,
  filtersFromParams,
  filtersToQuery,
  hourLabel,
  isCasesUnavailable,
  withFilters,
} from "./cases-presentation";
import { caseCounts, caseItem } from "./cases.test-fixtures";

const httpError = (status: number, code?: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "x" } } : {},
  });

describe("filtros e endereço", () => {
  const read = (query: string) => filtersFromParams(new URLSearchParams(query));

  it("sem nada no endereço é o padrão, e o padrão não escreve nada", () => {
    expect(read("")).toEqual(DEFAULT_CASE_FILTERS);
    expect(filtersToQuery(DEFAULT_CASE_FILTERS)).toBe("");
  });

  it("lê e devolve todos os filtros", () => {
    const query =
      "situacao=resolvidos&assunto=sem-gente&dono=eu&por=sistema&empresa=emp-1&cidade=S%C3%A3o+Paulo&de=2026-12-01&ate=2026-12-29";
    const filters = read(query);
    expect(filters).toEqual({
      tab: "CLOSED",
      group: "STAFFING",
      owner: "me",
      legacy: false,
      closedBy: "SYSTEM",
      companyUserId: "emp-1",
      cityId: "São Paulo",
      from: "2026-12-01",
      to: "2026-12-29",
    });
    expect(read(filtersToQuery(filters))).toEqual(filters);
  });

  it("valor estranho é ignorado", () => {
    expect(
      read("situacao=x&assunto=y&dono=z&antigos=sim&por=eu&empresa=a%20b&de=ontem&ate=2026-13-40"),
    ).toEqual(DEFAULT_CASE_FILTERS);
  });

  it("'resolvido por' só vale em Resolvidos", () => {
    expect(read("por=sistema").closedBy).toBeNull();
    const closed = withFilters(DEFAULT_CASE_FILTERS, { tab: "CLOSED", closedBy: "ADMIN" });
    expect(withFilters(closed, { tab: "WAITING" }).closedBy).toBeNull();
  });

  it("conta os filtros ligados (a situação e os antigos não são filtro)", () => {
    expect(activeFilterCount(read("situacao=esperando&antigos=1"), "")).toBe(0);
    expect(activeFilterCount(read("assunto=presenca&dono=ninguem"), "ana")).toBe(3);
  });
});

describe("números e textos", () => {
  it("o resumo só diz o que é maior que zero", () => {
    expect(countsSummary(caseCounts({ now: 1, overdue: 3, closedTodayBySystem: 4 }))).toEqual({
      urgent: ["1 é para agora", "3 passaram do prazo"],
      system: "o sistema resolveu 4 hoje",
    });
    expect(countsSummary(caseCounts({ now: 2, overdue: 1, closedTodayBySystem: null }))).toEqual({
      urgent: ["2 são para agora", "1 passou do prazo"],
      system: null,
    });
    expect(countsSummary(caseCounts({ now: 0, overdue: 0, closedTodayBySystem: 0 }))).toEqual({
      urgent: [],
      system: null,
    });
  });

  it("hora e dia são os de Brasília", () => {
    expect(hourLabel("2026-12-29T17:05:00.000Z")).toBe("14h05");
    expect(dayLabel("2026-12-28T02:00:00.000Z")).toBe("27/12");
  });

  it("faixa nova só quando band muda, na ordem recebida", () => {
    const items = [
      caseItem({ id: "a", band: "NOW" }),
      caseItem({ id: "b", band: "NOW" }),
      caseItem({ id: "c", band: "LATER" }),
      caseItem({ id: "d", band: "NOW" }),
    ];
    expect(bandGroups(items).map((g) => [g.band, g.items.map((i) => i.id)])).toEqual([
      ["NOW", ["a", "b"]],
      ["LATER", ["c"]],
      ["NOW", ["d"]],
    ]);
  });
});

describe("Central desligada", () => {
  it("404 sem ser caso não encontrado", () => {
    expect(isCasesUnavailable(httpError(404, "FEATURE_DISABLED"))).toBe(true);
    expect(isCasesUnavailable(httpError(404))).toBe(true);
    expect(isCasesUnavailable(httpError(404, "CASE_NOT_FOUND"))).toBe(false);
    expect(isCasesUnavailable(httpError(500))).toBe(false);
    expect(isCasesUnavailable(new Error("rede"))).toBe(false);
    expect(isCasesUnavailable(null)).toBe(false);
  });
});
