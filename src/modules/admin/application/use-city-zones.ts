"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createZoneGroup,
  getCityZones,
  getCityZonesDetail,
  getZoneGroupName,
  lookupZone,
  getVacancyZonePreview,
  setAlternativeDivision,
  setGroupZone,
  setNeighbor,
  setUnitZone,
  updateCityZone,
  updateCityZoneSettings,
} from "../infrastructure/city-zones-api";
import { ADMIN_GROUPS_KEYS } from "./use-admin-whatsapp-groups";

export const CITY_ZONE_KEYS = {
  all: ["admin", "city-zones"] as const,
  overview: ["admin", "city-zones", "overview"] as const,
  detail: (city: string) => ["admin", "city-zones", "detail", city] as const,
};

/** Dizem à tela se a chave de zonas está ligada na API. Erro ou desligada = a seção some. */
export function useCityZones() {
  return useQuery({ queryKey: CITY_ZONE_KEYS.overview, queryFn: getCityZones, staleTime: 30_000, retry: false });
}

export function useCityZonesDetail(cityIbgeCode: string) {
  return useQuery({
    queryKey: CITY_ZONE_KEYS.detail(cityIbgeCode),
    queryFn: () => getCityZonesDetail(cityIbgeCode),
    enabled: !!cityIbgeCode,
    staleTime: 15_000,
  });
}

function useZoneMutation<TVars>(fn: (v: TVars) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: CITY_ZONE_KEYS.all }),
  });
}

export const useUpdateCityZoneSettings = () =>
  useZoneMutation((v: { cityIbgeCode: string; patch: Parameters<typeof updateCityZoneSettings>[1] }) =>
    updateCityZoneSettings(v.cityIbgeCode, v.patch),
  );
export const useUpdateCityZone = () =>
  useZoneMutation((v: { zoneId: string; patch: Parameters<typeof updateCityZone>[1] }) =>
    updateCityZone(v.zoneId, v.patch),
  );
export const useSetUnitZone = () =>
  useZoneMutation((v: { cityIbgeCode: string; unitCode: string; zoneId: string }) =>
    setUnitZone(v.cityIbgeCode, v.unitCode, v.zoneId),
  );
export const useSetAlternativeDivision = () =>
  useZoneMutation((v: { cityIbgeCode: string; enable: boolean }) => setAlternativeDivision(v.cityIbgeCode, v.enable));
export const useSetNeighbor = () => useZoneMutation(setNeighbor);

/** Liga/desliga o grupo de uma zona; a lista de grupos da tela também relê. */
export function useSetGroupZone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { groupId: string; zoneId?: string }) => setGroupZone(v.groupId, v.zoneId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CITY_ZONE_KEYS.all });
      qc.invalidateQueries({ queryKey: ADMIN_GROUPS_KEYS.list });
    },
  });
}

export function useCreateZoneGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createZoneGroup,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CITY_ZONE_KEYS.all });
      qc.invalidateQueries({ queryKey: ADMIN_GROUPS_KEYS.list });
    },
  });
}

export const fetchZoneGroupName = getZoneGroupName;
export const fetchZoneLookup = lookupZone;
export const fetchVacancyZonePreview = getVacancyZonePreview;
