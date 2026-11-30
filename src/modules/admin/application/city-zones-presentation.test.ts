import { describe, expect, it } from "vitest";
import type { CitySettings, CityZone, CityZoneUnit } from "../infrastructure/city-zones-api";
import {
  groupUnitsByZone,
  groupsLinkableToZone,
  linkGroupEffect,
  parseCoordinate,
  settingsToForm,
  stageDelayText,
  stagesSummary,
  toggleZonesWarning,
  validateZoneSettings,
} from "./city-zones-presentation";

const settings: CitySettings = {
  cityIbgeCode: "3550308",
  uf: "SP",
  cityName: "São Paulo",
  enabled: false,
  borderKm: 1,
  escalationMinutes: 15,
  cityWideMinutes: 30,
  minLeadMinutes: 60,
  legacyCityGroupsMode: "ALL",
  maxZonesPerFreelancer: 3,
};

describe("validateZoneSettings", () => {
  it("aceita os padrões", () => {
    const r = validateZoneSettings(settingsToForm(settings));
    expect(r.errors).toEqual([]);
    expect(r.patch).toMatchObject({ borderKm: 1, escalationMinutes: 15, cityWideMinutes: 30, minLeadMinutes: 60 });
  });
  it("aceita vírgula na divisa", () => {
    const r = validateZoneSettings({ ...settingsToForm(settings), borderKm: "1,5" });
    expect(r.patch?.borderKm).toBe(1.5);
  });
  it("recusa fora dos limites e cidade que não sai depois das vizinhas", () => {
    const r = validateZoneSettings({ ...settingsToForm(settings), borderKm: "4", escalationMinutes: "40", cityWideMinutes: "30" });
    expect(r.patch).toBeNull();
    expect(r.errors).toHaveLength(2);
  });
  it("recusa minutos quebrados e vazios", () => {
    expect(validateZoneSettings({ ...settingsToForm(settings), escalationMinutes: "1.5" }).patch).toBeNull();
    expect(validateZoneSettings({ ...settingsToForm(settings), minLeadMinutes: "" }).patch).toBeNull();
    expect(validateZoneSettings({ ...settingsToForm(settings), cityWideMinutes: "91" }).patch).toBeNull();
  });
});

describe("avisos e resumo", () => {
  it("ligar diz o que muda, com os números do ajuste", () => {
    const text = toggleZonesWarning("São Paulo", true, settings).join(" ");
    expect(text).toContain("15 min");
    expect(text).toContain("30 min");
    expect(text).toContain("60 min");
    expect(text).toContain("Vagas que já saíram não mudam");
  });
  it("desligar volta ao jeito antigo", () => {
    expect(toggleZonesWarning("São Paulo", false, settings)[0]).toContain("voltam a ir para os grupos da cidade toda");
  });
  it("resumo das etapas cita os minutos", () => {
    expect(stagesSummary(settings).join(" ")).toContain("15 min depois da publicação");
  });
  it("texto do atraso", () => {
    expect(stageDelayText(0, 2)).toBe("na hora, para 2 grupos");
    expect(stageDelayText(15, 0)).toBe("15 min depois da publicação, para nenhum grupo");
  });
});

describe("groupUnitsByZone", () => {
  const zones: CityZone[] = [
    { id: "b", code: 2, name: "Leste A", officialName: null, description: null, active: true, sort: 2, parentCode: null },
    { id: "a", code: 1, name: "Centro", officialName: null, description: null, active: true, sort: 1, parentCode: null },
  ];
  const unit = (unitCode: string, unitName: string, zoneId: string | null): CityZoneUnit => ({
    unitCode, unitName, zoneId, altZoneId: null, hasPolygon: true, source: null, sourceDate: null,
  });
  it("ordena as zonas e os distritos e separa por zona", () => {
    const rows = groupUnitsByZone(zones, [unit("1", "Sé", "a"), unit("2", "Brás", "a"), unit("3", "Tatuapé", "b"), unit("4", "Sem", null)]);
    expect(rows.map((r) => r.zone.name)).toEqual(["Centro", "Leste A"]);
    expect(rows[0].units.map((u) => u.unitName)).toEqual(["Brás", "Sé"]);
    expect(rows[1].units).toHaveLength(1);
  });
});

describe("coordenadas e ligação", () => {
  it("lê latitude e longitude", () => {
    expect(parseCoordinate("-23,55", "lat")).toBe(-23.55);
    expect(parseCoordinate("-46.63", "lng")).toBe(-46.63);
    expect(parseCoordinate("120", "lat")).toBeNull();
    expect(parseCoordinate("abc", "lng")).toBeNull();
  });
  it("efeito de ligar o grupo", () => {
    expect(linkGroupEffect("Centro")).toContain('"Centro"');
    expect(linkGroupEffect(null)).toContain("cidade toda");
  });
});

describe("achado 10: ligar grupo existente só mostra grupos da cidade da zona", () => {
  const g = (name: string, city: string | null, uf: string | null, kind = "CITY") => ({ name, city, uf, kind });
  it("filtra pela cidade e UF da zona (sem diferença de acento ou caixa), não pela UF sozinha", () => {
    const groups = [
      g("Vagas Freela São Paulo SP", "São Paulo", "SP"),
      g("Vagas Freela Sao Paulo SP #2", "SAO PAULO", "SP"),
      g("Vagas Freela Campinas SP", "Campinas", "SP"),
      g("Vagas Freela São Paulo RJ", "São Paulo", "RJ"),
      g("Dedicado", "São Paulo", "SP", "DEDICATED"),
      g("Sem cidade", null, "SP"),
    ];
    expect(groupsLinkableToZone(groups, settings).map((x) => x.name)).toEqual([
      "Vagas Freela São Paulo SP",
      "Vagas Freela Sao Paulo SP #2",
    ]);
  });
});
