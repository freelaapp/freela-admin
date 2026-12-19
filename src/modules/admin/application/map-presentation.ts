import type {
  MapDayCounts,
  MapFreelancerProfile,
  MapNearbyPerson,
  MapPerson,
  MapPersonRelation,
  MapVacancy,
  MapVacancyState,
} from "../infrastructure/map-api";
import type { VacancyCandidacyItem } from "../infrastructure/admin-api";

export const STATE_LABEL: Record<MapVacancyState, string> = {
  EMPTY: "Sem ninguém",
  CONFIRMED: "Titular confirmado",
  IN_PROGRESS: "Em andamento",
  DONE: "Encerrada",
  PROBLEM: "Problema",
  CANCELLED: "Cancelada",
};

export const STATE_COLOR: Record<MapVacancyState, string> = {
  EMPTY: "#f59e0b",
  CONFIRMED: "#16a34a",
  IN_PROGRESS: "#2563eb",
  DONE: "#64748b",
  PROBLEM: "#dc2626",
  CANCELLED: "#9ca3af",
};

/**
 * Em andamento com o turno acabado (lote de 01/12, item 1): mesma cor do "Em andamento" (a legenda
 * não ganha cor nova), com um "!" no pino e este texto no lugar do "Em andamento".
 */
export const AWAITING_CONFIRMATION_LABEL = "Turno acabou · falta confirmar";
export const AWAITING_CONFIRMATION_MARK = "!";

/** A vaga está em andamento com o turno já acabado (só com o campo da API). */
export function isAwaitingConfirmation(v: Pick<MapVacancy, "state" | "awaitingConfirmation">): boolean {
  return v.state === "IN_PROGRESS" && v.awaitingConfirmation === true;
}

/** O texto da situação da vaga na lista e no pino. */
export function vacancyStateLabel(v: Pick<MapVacancy, "state" | "awaitingConfirmation">): string {
  return isAwaitingConfirmation(v) ? AWAITING_CONFIRMATION_LABEL : STATE_LABEL[v.state];
}

/** A API manda o `awaitingConfirmation` (chave ligada): só aí a legenda ganha a linha do "!". */
export function hasAwaitingConfirmationField(vacancies: Pick<MapVacancy, "awaitingConfirmation">[]): boolean {
  return vacancies.some((v) => typeof v.awaitingConfirmation === "boolean");
}

export const ROLE_COLOR = { TITULAR: "#0f766e", RESERVE: "#7c3aed", NEARBY: "#475569" } as const;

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

/** "hoje", "amanhã" ou "no dia dd/mm": o dia da vaga comparado ao "hoje" do relógio da cidade dela. */
export function dayPhrase(startIso: string, now: Date = new Date(), tzShiftMinutes = 0): string {
  const day = todayBrt(new Date(startIso));
  const today = todayBrt(new Date(now.getTime() - tzShiftMinutes * 60_000));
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
  return `Oi ${nome}, temos uma vaga de ${v.title} ${dayPhrase(v.startTime, now, v.tzShiftMinutes)} às ${brtTime(v.startTime)}${onde ? ` em ${onde}` : ""}${km}. Topa?`;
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

// ─── Mapa v2 (lote da reunião de 30/11): contador do dia e modo reposição ───────────────────


const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * "7 vagas no dia: 2 no mapa, 5 canceladas, 0 sem localização" (telas.md c.1). A conta fecha
 * (no mapa + canceladas + sem localização = total). Com cidade: "Em Campinas: 1 vaga no dia: …".
 */
export function countsLine(c: MapDayCounts, city?: string | null): string {
  if (c.total === 0) return "Nenhuma vaga neste dia.";
  const texto = `${plural(c.total, "vaga", "vagas")} no dia: ${c.onMap} no mapa, ${plural(c.cancelled, "cancelada", "canceladas")}, ${c.withoutLocation} sem localização`;
  return city ? `Em ${city}: ${texto}` : texto;
}

/** O balão do "(?)" do contador: o que cada número conta e de onde vem. */
export const COUNTS_HELP =
  'Conta as vagas que começam neste dia, no horário de Brasília. Não entram vagas apagadas, de teste e de contas internas. "No mapa" são as não canceladas com localização (da vaga ou da empresa). "Canceladas" inclui as canceladas por falta de pagamento no horário de início.';

const TIER_LABEL: Record<string, string> = { OURO: "Ouro", PRATA: "Prata", BRONZE: "Bronze" };
export function tierLabel(tier: string | null | undefined): string | null {
  if (!tier) return null;
  return TIER_LABEL[tier.toUpperCase()] ?? tier;
}

/** Quem já saiu desta vaga (desistiu, saiu ou foi recusado): vai para o fim, em cinza. */
export const RELATIONS_GONE: ReadonlySet<MapPersonRelation> = new Set(["WITHDREW", "REMOVED", "REJECTED"]);

export type ReplacementOrder = "near" | "rating";

export interface ReplacementGroups {
  /** Candidatos pendentes desta vaga (já disseram que querem). */
  candidates: MapNearbyPerson[];
  others: MapNearbyPerson[];
  gone: MapNearbyPerson[];
  /** A lista inteira na ordem da tela: o número de cada pino é a posição aqui + 1. */
  ordered: MapNearbyPerson[];
}

function byRating(a: MapNearbyPerson, b: MapNearbyPerson): number {
  const ra = a.totalRatings > 0 && a.averageRating !== null ? a.averageRating : -1;
  const rb = b.totalRatings > 0 && b.averageRating !== null ? b.averageRating : -1;
  if (rb !== ra) return rb - ra;
  return (b.reputationScore ?? -1) - (a.reputationScore ?? -1);
}

function byDistance(a: MapNearbyPerson, b: MapNearbyPerson): number {
  return (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY);
}

/**
 * Grupos do modo reposição (telas.md c.2): JÁ SE CANDIDATARAM, OUTROS DA REGIÃO e JÁ SAÍRAM DESTA
 * VAGA. Dentro do grupo: "Mais perto" (padrão) ou "Melhor nota"; quem não tem cargo marcado vai
 * para o fim do grupo dos outros (tom mais claro na tela).
 */
export function groupReplacement(people: MapNearbyPerson[], order: ReplacementOrder): ReplacementGroups {
  const sort = order === "rating" ? byRating : byDistance;
  const candidates = people.filter((p) => p.relation === "CANDIDATE").sort(sort);
  const gone = people.filter((p) => p.relation !== null && RELATIONS_GONE.has(p.relation)).sort(sort);
  const others = people
    .filter((p) => p.relation !== "CANDIDATE" && !(p.relation !== null && RELATIONS_GONE.has(p.relation)))
    .sort((a, b) => {
      const semCargo = Number(a.roleMatch === "NO_ROLE_REGISTERED") - Number(b.roleMatch === "NO_ROLE_REGISTERED");
      return semCargo !== 0 ? semCargo : sort(a, b);
    });
  return { candidates, others, gone, ordered: [...candidates, ...others, ...gone] };
}

/** "2,1 km · ★ 4,9 (31) · Score 95 · 40 serviços · Ouro" — a linha de números de cada pessoa. */
export function replacementFacts(p: MapNearbyPerson): string {
  const nota =
    p.averageRating !== null && p.totalRatings > 0
      ? `★ ${p.averageRating.toFixed(1).replace(".", ",")} (${p.totalRatings})`
      : "Sem avaliações";
  return [
    formatKm(p),
    nota,
    typeof p.reputationScore === "number" ? `Score ${Math.round(p.reputationScore)}` : null,
    `${p.totalCompletedServices} ${p.totalCompletedServices === 1 ? "serviço" : "serviços"}`,
    tierLabel(p.tier),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "18h" / "18h30" em Brasília. */
function hourBr(iso: string): string {
  const [h, m] = brtTime(iso).split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

/** Selo da relação com a vaga: "Desistiu desta vaga às 17h40", "Candidato a esta vaga"… */
export function relationBadge(p: Pick<MapNearbyPerson, "relation" | "relationLabel" | "relationAt">): string | null {
  if (!p.relationLabel) return null;
  if (p.relationAt && (p.relation === "WITHDREW" || p.relation === "REMOVED")) {
    return `${p.relationLabel} às ${hourBr(p.relationAt)}`;
  }
  return p.relationLabel;
}

/**
 * Título da lista: "23 freelancers de Garçom a até 15 km" / "… a até 15 km, de todos os cargos".
 * Com a lista no limite da API (`capped`), o número não é o total do raio: "Os 100 freelancers de
 * Garçom mais perto, a até 15 km".
 */
export function replacementTitle(
  count: number,
  role: string,
  radiusKm: number,
  roleFiltered: boolean,
  capped = false,
): string {
  if (capped) {
    return roleFiltered
      ? `Os ${count} freelancers de ${role} mais perto, a até ${radiusKm} km`
      : `Os ${count} freelancers mais perto, a até ${radiusKm} km, de todos os cargos`;
  }
  const quem = plural(count, "freelancer", "freelancers");
  return roleFiltered ? `${quem} de ${role} a até ${radiusKm} km` : `${quem} a até ${radiusKm} km, de todos os cargos`;
}

/**
 * Mensagem pronta da reposição (editável, telas.md c.2), sem prometer "colocar na vaga" e sem o
 * valor (o mapa não recebe quanto o freelancer recebe).
 */
export function buildReplacementMessage(p: MapPerson, v: MapVacancy, now: Date = new Date()): string {
  const nome = (p.name ?? "").trim().split(/\s+/)[0] || "tudo bem";
  const lugar = v.contractorName ? ` no ${v.contractorName}${v.neighborhood ? ` (${v.neighborhood})` : ""}` : "";
  const km = p.distanceKm !== null ? `, a ${formatKm(p)} de você` : "";
  return `Oi, ${nome}! Aqui é do suporte do Freela. Abriu uma vaga de ${v.title} ${dayPhrase(v.startTime, now, v.tzShiftMinutes)}, das ${hourBr(v.startTime)} às ${hourBr(v.endTime)},${lugar}${km}. Consegue ir? Me responda aqui.`;
}

/**
 * O perfil do mapa no formato que o `CandidateProfileDialog` de hoje lê. Sem telefone (ele sai só
 * pelo clique, com registro); `id` = o usuário (não há candidatura).
 */
export function profileAsCandidacy(p: MapFreelancerProfile): VacancyCandidacyItem {
  return {
    id: p.userId,
    providerId: p.providerId,
    providerName: p.name,
    providerPhone: null,
    providerEmail: null,
    status: "NONE",
    createdAt: "",
    provider: {
      profileImage: p.avatarUrl,
      jobTitle: p.jobTitle,
      bio: p.bio,
      tier: p.tier,
      tierLabel: p.tierLabel,
      averageRating: p.averageRating,
      totalRatings: p.totalRatings,
      completedServices: p.completedServices,
      totalCompletedServices: p.totalCompletedServices,
      age: p.age,
      reputationScore: p.reputationScore,
      lowPriority: p.lowPriority,
      distanceInKm: p.distanceKm,
      distanceApprox: p.distanceApprox,
      neighborhood: p.neighborhood,
      city: p.city,
      uf: p.uf,
      curriculum: p.curriculum,
      presentationVideoUrl: p.presentationVideoUrl,
      providerGlobalId: null,
    },
  };
}

/** "Cargos: Garçom, Cumim" / "Cargo não informado". */
export function rolesLine(p: Pick<MapFreelancerProfile, "jobTitle" | "specialties">): string {
  const cargos = [...new Set([p.jobTitle, ...(p.specialties ?? [])].map((c) => c?.trim()).filter(Boolean))];
  return cargos.length ? `Cargos: ${cargos.join(", ")}` : "Cargo não informado";
}
