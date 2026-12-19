import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

/** `CANCELLED` só vem do mapa v2 (`MAP_ADMIN_V2_ENABLED`) e só com `includeCancelled`. */
export type MapVacancyState = "EMPTY" | "CONFIRMED" | "IN_PROGRESS" | "DONE" | "PROBLEM" | "CANCELLED";
export type MapPersonRole = "TITULAR" | "RESERVE" | "NEARBY";

export interface MapPerson {
  role: MapPersonRole;
  position: number | null;
  userId: string;
  name: string | null;
  phone: string | null;
  avatarUrl: string | null;
  averageRating: number | null;
  totalRatings: number;
  city: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  distanceApprox: boolean;
}

export interface MapVacancy {
  id: string;
  title: string;
  serviceType: string;
  contractorName: string | null;
  city: string | null;
  neighborhood: string | null;
  /** Hora de parede da cidade da vaga (-03:00). */
  startTime: string;
  endTime: string;
  /** Minutos que somados à parede dão o instante (Manaus 60). Ausente = Brasília (0). */
  tzShiftMinutes?: number;
  state: MapVacancyState;
  /**
   * Em andamento com o turno já acabado, esperando a empresa (ou o suporte) confirmar a presença.
   * Só vem com a chave `ADMIN_VACANCY_OPS_ENABLED` da API (lote de 01/12, item 1); o `state`
   * continua `IN_PROGRESS`. Ausente = o mapa de antes.
   */
  awaitingConfirmation?: boolean;
  latitude: number | null;
  longitude: number | null;
  titulars: MapPerson[];
  reserves: MapPerson[];
}

/**
 * Contadores do dia (mapa v2, lote da reunião de 30/11). A conta sempre fecha:
 * `onMap + withoutLocation + cancelled = total`. Contam todas as vagas que começam no dia
 * (Brasília), sem o limite de 200 do mapa.
 */
export interface MapDayCounts {
  total: number;
  onMap: number;
  withoutLocation: number;
  cancelled: number;
}

export interface AdminMap {
  generatedAt: string;
  date: string;
  cities: string[];
  vacancies: MapVacancy[];
  withoutLocation: MapVacancy[];
  truncated: boolean;
  /** Só com o mapa v2 ligado na API. Ausente = o mapa de antes (sem contador, canceladas e reposição). */
  counts?: MapDayCounts;
}

/** Relação da pessoa com a vaga (mapa v2): a candidatura mais recente dela nesta vaga. */
export type MapPersonRelation = "WITHDREW" | "REMOVED" | "REJECTED" | "CANDIDATE" | "NOT_SELECTED";

/** Freelancer em volta no mapa v2 (modo reposição): os campos a mais só vêm com a chave. */
export interface MapNearbyPerson extends MapPerson {
  providerId: string;
  jobTitle: string | null;
  /** BRONZE | PRATA | OURO. */
  tier: string | null;
  /** Score (0–100); só o Admin vê. */
  reputationScore: number | null;
  totalCompletedServices: number;
  hasVideo: boolean;
  /** Só com `sameRole=true` e cargo técnico. */
  roleMatch: "SAME_ROLE" | "NO_ROLE_REGISTERED" | null;
  relation: MapPersonRelation | null;
  relationLabel: string | null;
  relationAt: string | null;
}

export interface MapNearbyV2 {
  radiusKm: number;
  limit: number;
  /** O filtro de cargo valeu (cargo aberto a todos = sem filtro). */
  roleFilterApplied: boolean;
  people: MapNearbyPerson[];
}

/** Perfil de um freelancer aberto do mapa (mapa v2). SEM telefone. */
export interface MapFreelancerProfile {
  userId: string;
  providerId: string;
  name: string | null;
  avatarUrl: string | null;
  presentationVideoUrl: string | null;
  curriculum: unknown | null;
  bio: string | null;
  jobTitle: string | null;
  specialties: string[];
  city: string | null;
  neighborhood: string | null;
  uf: string | null;
  age: number | null;
  distanceKm: number | null;
  distanceApprox: boolean;
  averageRating: number | null;
  totalRatings: number;
  completedServices: number;
  totalCompletedServices: number;
  tier: string;
  tierLabel: string;
  reputationScore: number | null;
  lowPriority: boolean;
  relation: MapPersonRelation | null;
  relationLabel: string | null;
  relationAt: string | null;
}

export async function getAdminMap(
  params: { date?: string; city?: string; includeCancelled?: boolean },
  signal?: AbortSignal,
): Promise<AdminMap> {
  const res = await adminApi.get<{ data: AdminMap }>("/map", {
    signal,
    params: {
      ...(params.date ? { date: params.date } : {}),
      ...(params.city ? { city: params.city } : {}),
      // Mapa v2: a página só pede as canceladas depois de ver o contador (a chave ligada).
      ...(params.includeCancelled ? { includeCancelled: "true" } : {}),
    },
  });
  return res.data.data;
}

/** A chave MAP_ADMIN_ENABLED da API: o menu e a página só aparecem com ela ligada. */
export async function getMapEnabled(signal?: AbortSignal): Promise<boolean> {
  const res = await adminApi.get<{ data: { enabled: boolean } }>("/map/status", { signal });
  return res.data.data.enabled === true;
}

/** Freelancers em volta de UMA vaga (exige FREELANCERS; sem telefone, ponto arredondado). */
export async function getMapNearby(
  vacancyId: string,
  radiusKm: number,
  signal?: AbortSignal,
): Promise<MapPerson[]> {
  const res = await adminApi.get<{ data: { people: MapPerson[] } }>(
    `/map/vacancies/${encodeURIComponent(vacancyId)}/nearby`,
    { signal, params: { radiusKm } },
  );
  return res.data.data.people;
}

/**
 * Telefone de quem está em volta, pedido só na hora de mandar mensagem. Mapa v2: `context` diz de
 * onde veio o pedido (vai para o registro de quem viu o telefone); sem ele, o pedido de antes.
 */
export async function getMapContact(
  vacancyId: string,
  userId: string,
  context?: "MAP_NEARBY" | "MAP_PROFILE",
): Promise<string> {
  const res = await adminApi.get<{ data: { phone: string } }>(
    `/map/vacancies/${encodeURIComponent(vacancyId)}/nearby/${encodeURIComponent(userId)}/contact`,
    context ? { params: { context } } : undefined,
  );
  return res.data.data.phone;
}

/**
 * Freelancers em volta no modo reposição (mapa v2): `sameRole` filtra pelo cargo da vaga (e o
 * auxiliar dele) ANTES do limite, e cada pessoa vem com a relação com a vaga.
 */
export async function getMapNearbyV2(
  vacancyId: string,
  params: { radiusKm: number; sameRole: boolean },
  signal?: AbortSignal,
): Promise<MapNearbyV2> {
  const res = await adminApi.get<{ data: MapNearbyV2 }>(
    `/map/vacancies/${encodeURIComponent(vacancyId)}/nearby`,
    {
      signal,
      // O limite máximo da API (100): a lista da reposição quer todos os do raio, não os 30 de antes.
      params: { radiusKm: params.radiusKm, limit: 100, ...(params.sameRole ? { sameRole: "true" } : {}) },
    },
  );
  return res.data.data;
}

/** Perfil de um freelancer em volta (mapa v2; exige Freelancers). Sem telefone. */
export async function getMapProfile(
  vacancyId: string,
  userId: string,
  signal?: AbortSignal,
): Promise<MapFreelancerProfile> {
  const res = await adminApi.get<{ data: MapFreelancerProfile }>(
    `/map/vacancies/${encodeURIComponent(vacancyId)}/nearby/${encodeURIComponent(userId)}/profile`,
    { signal },
  );
  return res.data.data;
}
