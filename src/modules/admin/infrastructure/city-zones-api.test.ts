import { describe, expect, it } from "vitest";
import { parseCityZonesDetail, parseCityZonesOverview, parseVacancyZonePreview, parseZoneLookup } from "./city-zones-api";

describe("parseCityZonesOverview (a aba só aparece com a chave ligada)", () => {
  it("resposta sem o campo, vazia ou torta = chave desligada", () => {
    expect(parseCityZonesOverview(undefined).featureEnabled).toBe(false);
    expect(parseCityZonesOverview({}).featureEnabled).toBe(false);
    expect(parseCityZonesOverview({ featureEnabled: "true" }).featureEnabled).toBe(false);
    expect(parseCityZonesOverview({ featureEnabled: false, cities: [{ cityName: "X", zones: 3 }] }).featureEnabled).toBe(false);
  });
  it("lê as cidades com os padrões do desenho quando faltam campos", () => {
    const o = parseCityZonesOverview({ featureEnabled: true, cities: [{ cityIbgeCode: "3550308", uf: "SP", cityName: "São Paulo", zones: 8, units: 96 }] });
    expect(o.featureEnabled).toBe(true);
    expect(o.cities[0]).toMatchObject({ zones: 8, enabled: false, escalationMinutes: 15, cityWideMinutes: 30, minLeadMinutes: 60, borderKm: 1, legacyCityGroupsMode: "ALL" });
  });
});

describe("outros leitores", () => {
  it("detalhe sem nada não quebra", () => {
    const d = parseCityZonesDetail({});
    expect(d.zones).toEqual([]);
    expect(d.featureEnabled).toBe(false);
    expect(d.alerts.zonesWithoutGroup).toEqual([]);
  });
  it("avisos no formato real da API (listas de nomes) e dos grupos com rótulo (objetos)", () => {
    const d = parseCityZonesDetail({
      settings: { cityIbgeCode: "3550308", uf: "SP", cityName: "São Paulo", enabled: true, borderKm: 1.5 },
      neighbors: [{ zoneAId: "a", zoneBId: "b", sharedBorderKm: 4.2, manual: false }],
      alerts: {
        unitsWithoutPolygon: ["Sé"],
        unitsInInactiveZone: [],
        zonesWithoutGroup: ["Centro", "Oeste"],
        groupsInInactiveZone: ["Vagas Freela São Paulo SP - Sul 2"],
        labeledGroupsWithoutZone: [{ jid: "1@g.us", name: "Vagas Freela São Paulo SP - Leste A", label: "Leste A" }],
      },
    });
    expect(d.settings).toMatchObject({ cityName: "São Paulo", uf: "SP", borderKm: 1.5 });
    expect(d.neighbors[0].sharedBorderKm).toBe(4.2);
    expect(d.alerts.zonesWithoutGroup).toEqual(["Centro", "Oeste"]);
    expect(d.alerts.unitsWithoutPolygon).toEqual(["Sé"]);
    expect(d.alerts.labeledGroupsWithoutZone[0].label).toBe("Leste A");
  });
  it("prévia da vaga sem zona = null", () => {
    expect(parseVacancyZonePreview({})).toBeNull();
    expect(parseVacancyZonePreview({ zone: { zoneName: "Centro", stageDelays: [{ stage: 1, delayMinutes: 15, groups: 2 }] } })).toMatchObject({
      zoneName: "Centro",
      stageDelays: [{ stage: 1, delayMinutes: 15, groups: 2 }],
    });
  });
  it("conferência de endereço com base desconhecida vira NONE", () => {
    expect(parseZoneLookup({ basis: "XYZ", zone: null }).basis).toBe("NONE");
    expect(parseZoneLookup({ basis: "POINT", zone: { name: "Centro" }, cityEnabled: true })).toMatchObject({ basis: "POINT", cityEnabled: true });
  });
});
