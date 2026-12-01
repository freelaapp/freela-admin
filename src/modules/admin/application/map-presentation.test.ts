import { describe, expect, it } from "vitest";
import { STATE_COLOR, STATE_LABEL, brtTime, buildMessage, dayPhrase, formatKm, stackOffsets, todayBrt } from "./map-presentation";
import type { MapPerson, MapVacancy } from "../infrastructure/map-api";

const p = { name: "Ana Souza", distanceKm: 3.24, distanceApprox: false, role: "NEARBY" } as MapPerson;
const v = { title: "Garçom", startTime: "2026-11-28T22:30:00Z", neighborhood: "Centro", city: "Valinhos" } as MapVacancy;

// Sábado 28/11/2026, 10h em Brasília.
const NOW = new Date("2026-11-28T13:00:00Z");

describe("map-presentation", () => {
  it("monta a mensagem pronta (vaga de hoje)", () => {
    expect(buildMessage(p, v, NOW)).toBe("Oi Ana, temos uma vaga de Garçom hoje às 19:30 em Centro, a 3,2 km de você. Topa?");
  });
  // Achado 6: o texto precisa dizer o dia certo da vaga, não sempre "hoje".
  it("diz amanhã ou a data quando a vaga não é de hoje", () => {
    const amanha = { ...v, startTime: "2026-11-29T22:30:00Z" } as MapVacancy;
    expect(buildMessage(p, amanha, NOW)).toContain("amanhã às 19:30");
    expect(buildMessage(p, amanha, NOW)).not.toContain("hoje");
    const depois = { ...v, startTime: "2026-12-05T22:30:00Z" } as MapVacancy;
    expect(buildMessage(p, depois, NOW)).toContain("no dia 05/12 às 19:30");
    const ontem = { ...v, startTime: "2026-11-27T22:30:00Z" } as MapVacancy;
    expect(buildMessage(p, ontem, NOW)).toContain("no dia 27/11 às 19:30");
  });
  it("usa o dia de Brasília: vaga às 23h de sábado (02h UTC de domingo) ainda é de sábado", () => {
    const noite = { ...v, startTime: "2026-11-29T02:00:00Z" } as MapVacancy;
    expect(dayPhrase(noite.startTime, NOW)).toBe("hoje");
  });
  // Achado 7 (lado do painel): km aproximado não pode virar "a 3,2 km" exato.
  it("com distância aproximada a mensagem diz 'cerca de'", () => {
    const msg = buildMessage({ ...p, distanceApprox: true }, v, NOW);
    expect(msg).toContain("a cerca de 3,2 km de você");
  });
  // Achado 8: encerrada tem rótulo e cor próprios.
  it("vaga encerrada não é 'Em andamento'", () => {
    expect(STATE_LABEL.DONE).toBe("Encerrada");
    expect(STATE_COLOR.DONE).not.toBe(STATE_COLOR.IN_PROGRESS);
  });
  it("omite o km quando não há distância", () => {
    expect(buildMessage({ ...p, distanceKm: null }, v, NOW)).not.toContain("km");
  });
  it("formata km e marca aproximado", () => {
    expect(formatKm({ distanceKm: 2, distanceApprox: true })).toBe("~2,0 km (aprox.)");
    expect(formatKm({ distanceKm: null, distanceApprox: false })).toBe("distância indisponível");
  });
  it("usa o horário de Brasília", () => {
    expect(brtTime("2026-11-28T02:10:00Z")).toBe("23:10");
    expect(todayBrt(new Date("2026-11-28T02:10:00Z"))).toBe("2026-11-27");
  });
});

describe("stackOffsets (vagas no mesmo local)", () => {
  const at = (id: string, lat: number | null, lng: number | null, startTime = "2026-11-30T21:00:00Z") => ({
    id,
    latitude: lat,
    longitude: lng,
    startTime,
  });

  it("vaga sozinha não é deslocada", () => {
    const out = stackOffsets([at("a", -23, -46.9), at("b", -23.1, -46.9)]);
    expect(out.size).toBe(0);
  });

  it("vagas no mesmo local ganham deslocamentos diferentes, todos com a contagem do grupo", () => {
    const out = stackOffsets([at("a", -23, -46.9), at("b", -23, -46.9), at("c", -23.000001, -46.900001)]);
    expect(out.size).toBe(3);
    const pos = [...out.values()].map((o) => `${o.dx},${o.dy}`);
    expect(new Set(pos).size).toBe(3);
    expect([...out.values()].every((o) => o.count === 3)).toBe(true);
    // Ninguém fica no centro (o pino de cima tapava o de baixo).
    expect([...out.values()].every((o) => Math.hypot(o.dx, o.dy) >= 16)).toBe(true);
  });

  it("a posição no círculo segue o horário de início, não a ordem da lista (não pula a cada recarga)", () => {
    const cedo = at("z", -23, -46.9, "2026-11-30T18:00:00Z");
    const tarde = at("a", -23, -46.9, "2026-11-30T22:00:00Z");
    const ida = stackOffsets([cedo, tarde]);
    const volta = stackOffsets([tarde, cedo]);
    expect(ida.get("z")).toEqual(volta.get("z"));
    // A primeira do dia fica em cima.
    expect(ida.get("z")).toEqual({ dx: 0, dy: -16, count: 2 });
  });

  it("vaga sem local fica de fora; grupos grandes abrem um círculo maior", () => {
    const muitas = Array.from({ length: 10 }, (_, i) => at(`v${i}`, -23, -46.9));
    const out = stackOffsets([...muitas, at("sem", null, null)]);
    expect(out.has("sem")).toBe(false);
    const raio = Math.hypot(out.get("v0")!.dx, out.get("v0")!.dy);
    expect(raio).toBeGreaterThan(40);
  });
});
