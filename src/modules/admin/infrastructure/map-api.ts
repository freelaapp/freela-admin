import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

export type MapVacancyState = "EMPTY" | "CONFIRMED" | "IN_PROGRESS" | "PROBLEM";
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
  nearby: MapPerson[];
}

export interface AdminMap {
  generatedAt: string;
  date: string;
  radiusKm: number;
  nearbyLimit: number;
  cities: string[];
  vacancies: MapVacancy[];
  withoutLocation: MapVacancy[];
  truncated: boolean;
}

export async function getAdminMap(params: {
  date?: string;
  city?: string;
  radiusKm?: number;
}): Promise<AdminMap> {
  const res = await adminApi.get<{ data: AdminMap }>("/map", {
    params: {
      ...(params.date ? { date: params.date } : {}),
      ...(params.city ? { city: params.city } : {}),
      ...(params.radiusKm ? { radiusKm: params.radiusKm } : {}),
    },
  });
  return res.data.data;
}
