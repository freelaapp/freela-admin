import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

export type MapVacancyState = "EMPTY" | "CONFIRMED" | "IN_PROGRESS" | "DONE" | "PROBLEM";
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
  startTime: string;
  endTime: string;
  state: MapVacancyState;
  latitude: number | null;
  longitude: number | null;
  titulars: MapPerson[];
  reserves: MapPerson[];
}

export interface AdminMap {
  generatedAt: string;
  date: string;
  cities: string[];
  vacancies: MapVacancy[];
  withoutLocation: MapVacancy[];
  truncated: boolean;
}

export async function getAdminMap(
  params: { date?: string; city?: string },
  signal?: AbortSignal,
): Promise<AdminMap> {
  const res = await adminApi.get<{ data: AdminMap }>("/map", {
    signal,
    params: {
      ...(params.date ? { date: params.date } : {}),
      ...(params.city ? { city: params.city } : {}),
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

/** Telefone de quem está em volta, pedido só na hora de mandar mensagem. */
export async function getMapContact(vacancyId: string, userId: string): Promise<string> {
  const res = await adminApi.get<{ data: { phone: string } }>(
    `/map/vacancies/${encodeURIComponent(vacancyId)}/nearby/${encodeURIComponent(userId)}/contact`,
  );
  return res.data.data.phone;
}
