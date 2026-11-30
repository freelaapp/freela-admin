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
