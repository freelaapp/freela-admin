import type { MapPerson, MapVacancy, MapVacancyState } from "../infrastructure/map-api";

export const STATE_LABEL: Record<MapVacancyState, string> = {
  EMPTY: "Sem ninguém",
  CONFIRMED: "Titular confirmado",
  IN_PROGRESS: "Em andamento",
  DONE: "Encerrada",
  PROBLEM: "Problema",
};

export const STATE_COLOR: Record<MapVacancyState, string> = {
  EMPTY: "#f59e0b",
  CONFIRMED: "#16a34a",
  IN_PROGRESS: "#2563eb",
  DONE: "#64748b",
  PROBLEM: "#dc2626",
};

export const ROLE_COLOR = { TITULAR: "#0f766e", RESERVE: "#7c3aed", NEARBY: "#94a3b8" } as const;

export const ROLE_LABEL = { TITULAR: "Titular", RESERVE: "Suplente", NEARBY: "Freelancer da região" } as const;

export function personRoleLabel(p: MapPerson): string {
  return p.role === "RESERVE" && p.position ? `Suplente ${p.position}` : ROLE_LABEL[p.role];
}

export function formatKm(p: Pick<MapPerson, "distanceKm" | "distanceApprox">): string {
  if (p.distanceKm === null) return "distância indisponível";
  const n = p.distanceKm.toFixed(1).replace(".", ",");
  return p.distanceApprox ? `~${n} km (aprox.)` : `${n} km`;
}

/** Hora em Brasília, "HH:mm". */
export function brtTime(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 3 * 3_600_000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export function todayBrt(now: Date = new Date()): string {
  return new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** "hoje", "amanhã" ou "no dia dd/mm": o dia da vaga em Brasília comparado ao de hoje. */
export function dayPhrase(startIso: string, now: Date = new Date()): string {
  const day = todayBrt(new Date(startIso));
  const today = todayBrt(now);
  const diff = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  if (diff === 0) return "hoje";
  if (diff === 1) return "amanhã";
  const [, mm, dd] = day.split("-");
  return `no dia ${dd}/${mm}`;
}

/** Mensagem pronta (editável) para chamar o freelancer para a vaga. */
export function buildMessage(p: MapPerson, v: MapVacancy, now: Date = new Date()): string {
  const nome = (p.name ?? "").trim().split(/\s+/)[0] || "tudo bem";
  const onde = v.neighborhood ?? v.city;
  const km =
    p.distanceKm !== null
      ? `, a ${p.distanceApprox ? "cerca de " : ""}${p.distanceKm.toFixed(1).replace(".", ",")} km de você`
      : "";
  return `Oi ${nome}, temos uma vaga de ${v.title} ${dayPhrase(v.startTime, now)} às ${brtTime(v.startTime)}${onde ? ` em ${onde}` : ""}${km}. Topa?`;
}

/** Deslocamento, em pixels, de uma vaga que divide o local com outras (ver `stackOffsets`). */
export interface StackOffset {
  dx: number;
  dy: number;
  /** Quantas vagas estão nesse mesmo local (2 ou mais). */
  count: number;
}

/** Distância entre os centros de dois pinos vizinhos no círculo (o pino tem ~24 px). */
const STACK_GAP_PX = 28;
const STACK_MIN_RADIUS_PX = 16;

/**
 * Vagas no MESMO local (mesma latitude/longitude até a 5ª casa, ~1 m) — o caso de toda vaga de
 * uma empresa sem local próprio, que cai no endereço da empresa. Sem isto o pino de cima tapava os
 * outros, e o mapa parecia ter uma vaga só.
 *
 * Cada vaga do grupo ganha um deslocamento em pixels num círculo em volta do local (fica igual em
 * qualquer zoom). Vaga sozinha não entra no mapa devolvido: continua exatamente no lugar dela.
 * A ordem no círculo é a do horário de início (depois o id), para o pino não trocar de lugar a
 * cada recarga.
 */
export function stackOffsets(
  vacancies: readonly Pick<MapVacancy, "id" | "latitude" | "longitude" | "startTime">[],
): Map<string, StackOffset> {
  const groups = new Map<string, Pick<MapVacancy, "id" | "startTime">[]>();
  for (const v of vacancies) {
    if (v.latitude === null || v.longitude === null) continue;
    const key = `${v.latitude.toFixed(5)},${v.longitude.toFixed(5)}`;
    const list = groups.get(key) ?? [];
    list.push(v);
    groups.set(key, list);
  }
  const out = new Map<string, StackOffset>();
  for (const list of groups.values()) {
    const count = list.length;
    if (count < 2) continue;
    const sorted = [...list].sort(
      (a, b) => a.startTime.localeCompare(b.startTime) || a.id.localeCompare(b.id),
    );
    const radius = Math.max(STACK_MIN_RADIUS_PX, Math.round((count * STACK_GAP_PX) / (2 * Math.PI)));
    sorted.forEach((v, i) => {
      // Começa em cima (−90°) e anda no sentido do relógio.
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
      out.set(v.id, {
        // `|| 0` troca o −0 do arredondamento por 0.
        dx: Math.round(radius * Math.cos(angle)) || 0,
        dy: Math.round(radius * Math.sin(angle)) || 0,
        count,
      });
    });
  }
  return out;
}
