import { describe, expect, it } from "vitest";
import { formatRatingCut, parseRatingCut, PRESELECTION_INDICATORS, validatePreselectionDraft } from "./freela-vip-preselection";

const ok = Object.fromEntries(PRESELECTION_INDICATORS.map((i) => [i.key, "10"]));

describe("validatePreselectionDraft", () => {
  it("aceita pesos, folga e vagas válidos e escreve a conta", () => {
    const r = validatePreselectionDraft({ weights: ok, slack: "50", members: "12" });
    expect(r.errors).toEqual([]);
    expect(r.example).toBe("12 vagas + 50% = 18 convites");
    expect(r.value?.defaultSlackPercent).toBe(50);
    expect(r.value?.weights.rating).toBe(10);
  });
  it("recusa peso fora da faixa, tudo zero, folga e vagas inválidas", () => {
    expect(validatePreselectionDraft({ weights: { ...ok, rating: "101" }, slack: "50", members: "30" }).errors).toHaveLength(1);
    expect(validatePreselectionDraft({ weights: { ...ok, rating: "1,5" }, slack: "50", members: "30" }).value).toBeNull();
    const zeros = Object.fromEntries(PRESELECTION_INDICATORS.map((i) => [i.key, "0"]));
    expect(validatePreselectionDraft({ weights: zeros, slack: "50", members: "30" }).errors[0]).toContain("maior que zero");
    expect(validatePreselectionDraft({ weights: ok, slack: "301", members: "30" }).errors).toHaveLength(1);
    expect(validatePreselectionDraft({ weights: ok, slack: "50", members: "0" }).errors).toHaveLength(1);
  });
  it("só existem os 6 indicadores permitidos (sem recusa, aceite ou tempo de uso)", () => {
    expect(PRESELECTION_INDICATORS.map((i) => i.key)).toEqual(["workedHere", "rating", "attendance", "distance", "completeness", "experience"]);
  });
});

describe("nota de corte", () => {
  it("lê com vírgula ou ponto; vazio = sem valor", () => {
    expect(parseRatingCut("4,5")).toEqual({ value: 4.5, error: null });
    expect(parseRatingCut(" 4.5 ")).toEqual({ value: 4.5, error: null });
    expect(parseRatingCut("0")).toEqual({ value: 0, error: null });
    expect(parseRatingCut("5")).toEqual({ value: 5, error: null });
    expect(parseRatingCut("")).toEqual({ value: null, error: null });
  });
  it("recusa fora de 0 a 5, duas casas e texto", () => {
    for (const bad of ["5,5", "4,55", "-1", "10", "abc", "4,"]) {
      expect(parseRatingCut(bad).error).toMatch(/0 a 5/);
    }
  });
  it("mostra com vírgula e uma casa", () => {
    expect(formatRatingCut(4.5)).toBe("4,5");
    expect(formatRatingCut(4)).toBe("4,0");
    expect(formatRatingCut(null)).toBe("");
    expect(formatRatingCut(undefined)).toBe("");
  });
  it("na configuração: vazio manda null (sem corte), número manda o corte, sem o campo não manda nada", () => {
    expect(validatePreselectionDraft({ weights: ok, slack: "100", members: "30", minRating: "" }).value).toHaveProperty("minAverageRating", null);
    expect(validatePreselectionDraft({ weights: ok, slack: "100", members: "30", minRating: "4,5" }).value?.minAverageRating).toBe(4.5);
    expect(validatePreselectionDraft({ weights: ok, slack: "100", members: "30" }).value).not.toHaveProperty("minAverageRating");
    const bad = validatePreselectionDraft({ weights: ok, slack: "100", members: "30", minRating: "6" });
    expect(bad.value).toBeNull();
    expect(bad.errors[0]).toMatch(/nota de corte/);
  });
  it("30 vagas com folga de 100% = 60 convites (pedido do Diego)", () => {
    expect(validatePreselectionDraft({ weights: ok, slack: "100", members: "30" }).example).toBe("30 vagas + 100% = 60 convites");
  });
});
