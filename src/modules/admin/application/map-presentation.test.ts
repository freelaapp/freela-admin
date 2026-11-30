import { describe, expect, it } from "vitest";
import { STATE_COLOR, STATE_LABEL, brtTime, buildMessage, dayPhrase, formatKm, todayBrt } from "./map-presentation";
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
