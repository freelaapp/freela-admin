import { describe, expect, it } from "vitest";
import { STATE_COLOR, STATE_LABEL, brtTime, buildMessage, dayPhrase, formatKm, stackOffsets, todayBrt } from "./map-presentation";
import type { MapPerson, MapVacancy } from "../infrastructure/map-api";
import {
  buildReplacementMessage,
  countsLine,
  groupReplacement,
  profileAsCandidacy,
  relationBadge,
  replacementFacts,
  replacementTitle,
  rolesLine,
  tierLabel,
} from "./map-presentation";
import type { MapFreelancerProfile, MapNearbyPerson } from "../infrastructure/map-api";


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

// ─── Mapa v2 (lote da reunião de 30/11) ─────────────────────────────────────


const pessoa = (over: Partial<MapNearbyPerson>): MapNearbyPerson => ({
  role: "NEARBY",
  position: null,
  userId: "u",
  name: "Carla Dias",
  phone: null,
  avatarUrl: null,
  averageRating: 4.9,
  totalRatings: 31,
  city: "Campinas",
  neighborhood: null,
  latitude: -22.9,
  longitude: -47.06,
  distanceKm: 2.1,
  distanceApprox: false,
  providerId: "p",
  jobTitle: "Garçom",
  tier: "OURO",
  reputationScore: 95,
  totalCompletedServices: 40,
  hasVideo: true,
  roleMatch: "SAME_ROLE",
  relation: null,
  relationLabel: null,
  relationAt: null,
  ...over,
});

describe("mapa v2: contador do dia", () => {
  it("a conta fecha e fala no singular e plural", () => {
    expect(countsLine({ total: 7, onMap: 2, withoutLocation: 0, cancelled: 5 })).toBe(
      "7 vagas no dia: 2 no mapa, 5 canceladas, 0 sem localização",
    );
    expect(countsLine({ total: 1, onMap: 1, withoutLocation: 0, cancelled: 0 })).toBe(
      "1 vaga no dia: 1 no mapa, 0 canceladas, 0 sem localização",
    );
    expect(countsLine({ total: 1, onMap: 1, withoutLocation: 0, cancelled: 0 }, "Campinas")).toBe(
      "Em Campinas: 1 vaga no dia: 1 no mapa, 0 canceladas, 0 sem localização",
    );
    expect(countsLine({ total: 0, onMap: 0, withoutLocation: 0, cancelled: 0 })).toBe("Nenhuma vaga neste dia.");
  });
});

describe("mapa v2: modo reposição", () => {
  it("três grupos: candidatos, outros (sem cargo no fim) e quem saiu desta vaga", () => {
    const g = groupReplacement(
      [
        pessoa({ userId: "longe", distanceKm: 9 }),
        pessoa({ userId: "saiu", relation: "WITHDREW", relationLabel: "Desistiu desta vaga", distanceKm: 1 }),
        pessoa({ userId: "semcargo", roleMatch: "NO_ROLE_REGISTERED", distanceKm: 0.5 }),
        pessoa({ userId: "cand", relation: "CANDIDATE", relationLabel: "Candidato a esta vaga", distanceKm: 5 }),
        pessoa({ userId: "perto", distanceKm: 3 }),
        pessoa({ userId: "recusado", relation: "REJECTED", relationLabel: "Recusado pelo contratante nesta vaga" }),
      ],
      "near",
    );
    expect(g.candidates.map((p) => p.userId)).toEqual(["cand"]);
    expect(g.others.map((p) => p.userId)).toEqual(["perto", "longe", "semcargo"]);
    expect(g.gone.map((p) => p.userId)).toEqual(["saiu", "recusado"]);
    expect(g.ordered.map((p) => p.userId)).toEqual(["cand", "perto", "longe", "semcargo", "saiu", "recusado"]);
  });

  it("'Melhor nota' ordena pela nota, sem avaliação no fim", () => {
    const g = groupReplacement(
      [pessoa({ userId: "a", averageRating: 4.1 }), pessoa({ userId: "b", averageRating: null, totalRatings: 0 }), pessoa({ userId: "c", averageRating: 4.9 })],
      "rating",
    );
    expect(g.others.map((p) => p.userId)).toEqual(["c", "a", "b"]);
  });

  it("números da linha, selo da relação e título", () => {
    expect(replacementFacts(pessoa({}))).toBe("2,1 km · ★ 4,9 (31) · Score 95 · 40 serviços · Ouro");
    expect(replacementFacts(pessoa({ averageRating: null, totalRatings: 0, reputationScore: null, distanceApprox: true }))).toBe(
      "~2,1 km (aprox.) · Sem avaliações · 40 serviços · Ouro",
    );
    expect(
      relationBadge({ relation: "WITHDREW", relationLabel: "Desistiu desta vaga", relationAt: "2026-11-29T20:40:00Z" }),
    ).toBe("Desistiu desta vaga às 17h40");
    expect(relationBadge({ relation: "CANDIDATE", relationLabel: "Candidato a esta vaga", relationAt: "2026-11-29T20:40:00Z" })).toBe(
      "Candidato a esta vaga",
    );
    expect(replacementTitle(23, "Garçom", 15, true)).toBe("23 freelancers de Garçom a até 15 km");
    expect(replacementTitle(1, "Garçom", 30, false)).toBe("1 freelancer a até 30 km, de todos os cargos");
    // No limite da API o número não é o total do raio.
    expect(replacementTitle(100, "Garçom", 30, true, true)).toBe("Os 100 freelancers de Garçom mais perto, a até 30 km");
    expect(tierLabel("PRATA")).toBe("Prata");
  });

  it("mensagem pronta: sem prometer colocar na vaga e sem valor", () => {
    const vaga = {
      title: "Garçom", startTime: "2026-11-29T21:00:00Z", endTime: "2026-11-30T02:00:00Z",
      contractorName: "Coco Bambu Campinas", neighborhood: "Cambuí", city: "Campinas",
    } as MapVacancy;
    const msg = buildReplacementMessage(pessoa({}), vaga, new Date("2026-11-29T15:00:00Z"));
    expect(msg).toBe(
      "Oi, Carla! Aqui é do suporte do Freela. Abriu uma vaga de Garçom hoje, das 18h às 23h, no Coco Bambu Campinas (Cambuí), a 2,1 km de você. Consegue ir? Me responda aqui.",
    );
    expect(msg).not.toMatch(/colocar|R\$/);
  });

  it("perfil do mapa no formato do diálogo de hoje, sem telefone", () => {
    const perfil: MapFreelancerProfile = {
      userId: "u1", providerId: "p1", name: "Carla Dias", avatarUrl: null, presentationVideoUrl: null, curriculum: null,
      bio: "Oi", jobTitle: "Garçom", specialties: ["Cumim", "Garçom"], city: "Campinas", neighborhood: null, uf: "SP", age: 30,
      distanceKm: 2.1, distanceApprox: false, averageRating: 4.9, totalRatings: 31, completedServices: 5, totalCompletedServices: 40,
      tier: "OURO", tierLabel: "Ouro", reputationScore: 95, lowPriority: false, relation: null, relationLabel: null, relationAt: null,
    };
    const c = profileAsCandidacy(perfil);
    expect(c).toMatchObject({ id: "u1", providerId: "p1", providerName: "Carla Dias", providerPhone: null });
    expect(c.provider?.reputationScore).toBe(95);
    expect(rolesLine(perfil)).toBe("Cargos: Garçom, Cumim");
    expect(rolesLine({ jobTitle: null, specialties: [] })).toBe("Cargo não informado");
  });
});

// Lote de 01/12, item 1: o campo `awaitingConfirmation` (só com a chave da API) troca o texto da
// situação, sem cor nova.
describe("turno acabou · falta confirmar", () => {
  it("o texto da situação muda só para a em andamento com o campo verdadeiro", async () => {
    const { vacancyStateLabel, isAwaitingConfirmation, AWAITING_CONFIRMATION_LABEL } = await import("./map-presentation");
    expect(vacancyStateLabel({ state: "IN_PROGRESS", awaitingConfirmation: true })).toBe(AWAITING_CONFIRMATION_LABEL);
    expect(AWAITING_CONFIRMATION_LABEL).toBe("Turno acabou · falta confirmar");
    expect(vacancyStateLabel({ state: "IN_PROGRESS", awaitingConfirmation: false })).toBe("Em andamento");
    expect(vacancyStateLabel({ state: "IN_PROGRESS" })).toBe("Em andamento");
    // Campo verdadeiro em outro estado (não vem da API, mas não muda nada).
    expect(isAwaitingConfirmation({ state: "DONE", awaitingConfirmation: true })).toBe(false);
    expect(vacancyStateLabel({ state: "CONFIRMED" })).toBe("Titular confirmado");
  });

  it("a legenda só ganha a linha nova quando a API manda o campo (mesmo falso)", async () => {
    const { hasAwaitingConfirmationField } = await import("./map-presentation");
    expect(hasAwaitingConfirmationField([{}, {}])).toBe(false);
    expect(hasAwaitingConfirmationField([{}, { awaitingConfirmation: false }])).toBe(true);
    expect(hasAwaitingConfirmationField([])).toBe(false);
  });

  it("nenhuma cor nova: o mapa de cores continua com os mesmos 6 estados", () => {
    expect(Object.keys(STATE_COLOR).sort()).toEqual(Object.keys(STATE_LABEL).sort());
    expect(Object.keys(STATE_COLOR)).toHaveLength(6);
  });
});
