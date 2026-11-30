import { describe, expect, it } from "vitest";
import { PRESELECTION_INDICATORS, validatePreselectionDraft } from "./freela-vip-preselection";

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
