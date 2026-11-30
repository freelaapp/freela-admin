/* eslint-disable @typescript-eslint/no-explicit-any -- leitura tolerante da resposta da API (a tela não pode quebrar com campo faltando) */
import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Cliente das zonas das cidades (`/v1/admins/city-zones`). Respostas em `{ data }`; erros em
 * `{ error: { code, message } }`. Espelha o controller de zonas da API. Tudo isto só aparece
 * quando a API devolve `featureEnabled: true` (chave `CITY_ZONES_ENABLED`).
 */
const api = createAuthedClient("/v1/admins/city-zones");
const groupsApi = createAuthedClient("/v1/admins/vacancy-group-routes");
const barsAdminApi = createAuthedClient("/v1/bars-restaurants/admin");

export type LegacyCityGroupsMode = "ALL" | "LAST_STAGE" | "NONE";

export interface CitySettings {
  cityIbgeCode: string;
  uf: string;
  cityName: string;
  enabled: boolean;
  /** Faixa de divisa em km: vaga a menos disso da divisa também vai à zona do lado. */
  borderKm: number;
  /** Minutos depois da publicação para a vaga chegar às zonas vizinhas. */
  escalationMinutes: number;
  /** Minutos depois da publicação para a vaga chegar à cidade toda. */
  cityWideMinutes: number;
  /** Vaga que começa em menos de N minutos sai de uma vez, sem esperar. */
  minLeadMinutes: number;
  legacyCityGroupsMode: LegacyCityGroupsMode;
  maxZonesPerFreelancer: number;
}

export interface CityZonesListItem extends CitySettings {
  zones: number;
  units: number;
  unitsWithoutPolygon: number;
}

export interface CityZonesOverview {
  featureEnabled: boolean;
  cities: CityZonesListItem[];
}

export interface CityZone {
  id: string;
  code: number;
  name: string;
  officialName: string | null;
  description: string | null;
  active: boolean;
  sort: number;
  parentCode: number | null;
}

export interface CityZoneUnit {
  unitCode: string;
  unitName: string;
  zoneId: string | null;
  altZoneId: string | null;
  hasPolygon: boolean;
  source: string | null;
  sourceDate: string | null;
}

export interface CityZoneNeighbor {
  zoneAId: string;
  zoneBId: string;
  sharedBorderKm: number | null;
  manual: boolean;
}

export interface CityZoneGroup {
  id: string;
  groupJid: string | null;
  name: string;
  zoneId: string | null;
}

/** A API manda os avisos como listas de NOMES (texto); `labeledGroupsWithoutZone` traz objetos. */
export interface CityZoneAlerts {
  unitsWithoutPolygon: string[];
  unitsInInactiveZone: string[];
  zonesWithoutGroup: string[];
  groupsInInactiveZone: string[];
  labeledGroupsWithoutZone: Array<{ jid: string; name: string; label: string }>;
}

export interface CityZonesDetail {
  settings: CitySettings;
  zones: CityZone[];
  units: CityZoneUnit[];
  neighbors: CityZoneNeighbor[];
  groups: CityZoneGroup[];
  credit: string | null;
  featureEnabled: boolean;
  alerts: CityZoneAlerts;
}

export interface CityZoneSettingsPatch {
  enabled?: boolean;
  borderKm?: number;
  escalationMinutes?: number;
  cityWideMinutes?: number;
  minLeadMinutes?: number;
  legacyCityGroupsMode?: LegacyCityGroupsMode;
  maxZonesPerFreelancer?: number;
}

export type LookupBasis = "POINT" | "POINT_NEAREST" | "NEIGHBORHOOD" | "NONE";

export interface ZoneLookupResult {
  zone: { id?: string; name: string } | null;
  nearZones: Array<{ id?: string; name: string }>;
  basis: LookupBasis;
  cityEnabled: boolean;
}

export interface VacancyZonePreview {
  cityName: string | null;
  zoneName: string | null;
  basis: string | null;
  nearZoneNames: string[];
  stageDelays: Array<{ stage: number; delayMinutes: number; groups: number }>;
  skippedEscalation: boolean;
  alerts: string[];
}

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Aceita lista de textos (como a API manda) ou de objetos com `name`/`unitName`. */
const names = (v: unknown): string[] =>
  arr<any>(v)
    .map((x) => (typeof x === "string" ? x : String(x?.name ?? x?.unitName ?? "")))
    .filter((x) => x.length > 0);

const MODES: readonly string[] = ["ALL", "LAST_STAGE", "NONE"];

function parseSettings(raw: any): CitySettings {
  return {
    cityIbgeCode: String(raw?.cityIbgeCode ?? ""),
    uf: String(raw?.uf ?? ""),
    cityName: String(raw?.cityName ?? ""),
    enabled: raw?.enabled === true,
    borderKm: num(raw?.borderKm, 1),
    escalationMinutes: num(raw?.escalationMinutes, 15),
    cityWideMinutes: num(raw?.cityWideMinutes, 30),
    minLeadMinutes: num(raw?.minLeadMinutes, 60),
    legacyCityGroupsMode: MODES.includes(raw?.legacyCityGroupsMode) ? raw.legacyCityGroupsMode : "ALL",
    maxZonesPerFreelancer: num(raw?.maxZonesPerFreelancer, 3),
  };
}

/** Lê a lista de cidades. Sem o campo `featureEnabled` verdadeiro, a tela de zonas não aparece. */
export function parseCityZonesOverview(raw: any): CityZonesOverview {
  return {
    featureEnabled: raw?.featureEnabled === true,
    cities: arr<any>(raw?.cities).map((c) => ({
      ...parseSettings(c),
      zones: num(c?.zones),
      units: num(c?.units),
      unitsWithoutPolygon: num(c?.unitsWithoutPolygon),
    })),
  };
}

export function parseCityZonesDetail(raw: any): CityZonesDetail {
  const a = raw?.alerts ?? {};
  return {
    settings: parseSettings(raw?.settings),
    featureEnabled: raw?.featureEnabled === true,
    credit: str(raw?.credit),
    zones: arr<any>(raw?.zones).map((z) => ({
      id: String(z.id),
      code: num(z.code),
      name: String(z.name ?? ""),
      officialName: str(z.officialName),
      description: str(z.description),
      active: z.active !== false,
      sort: num(z.sort),
      parentCode: typeof z.parentCode === "number" ? z.parentCode : null,
    })),
    units: arr<any>(raw?.units).map((u) => ({
      unitCode: String(u.unitCode),
      unitName: String(u.unitName ?? u.unitCode),
      zoneId: str(u.zoneId),
      altZoneId: str(u.altZoneId),
      hasPolygon: u.hasPolygon === true,
      source: str(u.source),
      sourceDate: str(u.sourceDate),
    })),
    neighbors: arr<any>(raw?.neighbors).map((n) => ({
      zoneAId: String(n.zoneAId),
      zoneBId: String(n.zoneBId),
      sharedBorderKm: typeof n.sharedBorderKm === "number" ? n.sharedBorderKm : null,
      manual: n.manual === true,
    })),
    groups: arr<any>(raw?.groups).map((g) => ({
      id: String(g.id),
      groupJid: str(g.groupJid),
      name: String(g.name ?? ""),
      zoneId: str(g.zoneId),
    })),
    alerts: {
      unitsWithoutPolygon: names(a.unitsWithoutPolygon),
      unitsInInactiveZone: names(a.unitsInInactiveZone),
      zonesWithoutGroup: names(a.zonesWithoutGroup),
      groupsInInactiveZone: names(a.groupsInInactiveZone),
      labeledGroupsWithoutZone: arr<any>(a.labeledGroupsWithoutZone).map((g) => ({
        jid: String(g?.jid ?? ""),
        name: String(g?.name ?? ""),
        label: String(g?.label ?? ""),
      })),
    },
  };
}

export function parseZoneLookup(raw: any): ZoneLookupResult {
  const basis: LookupBasis = ["POINT", "POINT_NEAREST", "NEIGHBORHOOD", "NONE"].includes(raw?.basis) ? raw.basis : "NONE";
  const named = (z: any) => ({ id: typeof z?.id === "string" ? z.id : undefined, name: String(z?.name ?? "") });
  return {
    zone: raw?.zone ? named(raw.zone) : null,
    nearZones: arr<any>(raw?.nearZones).map(named),
    basis,
    cityEnabled: raw?.cityEnabled === true,
  };
}

/** Só o bloco `zone` da prévia do disparo da vaga; `null` quando a cidade/chave está desligada. */
export function parseVacancyZonePreview(raw: any): VacancyZonePreview | null {
  const z = raw?.zone;
  if (!z || typeof z !== "object") return null;
  return {
    cityName: str(z.cityName),
    zoneName: str(z.zoneName),
    basis: str(z.basis),
    nearZoneNames: arr<unknown>(z.nearZoneNames).filter((n): n is string => typeof n === "string"),
    stageDelays: arr<any>(z.stageDelays).map((s) => ({
      stage: num(s.stage),
      delayMinutes: num(s.delayMinutes),
      groups: num(s.groups),
    })),
    skippedEscalation: z.skippedEscalation === true,
    alerts: arr<unknown>(z.alerts).filter((n): n is string => typeof n === "string"),
  };
}

export async function getCityZones(): Promise<CityZonesOverview> {
  const res = await api.get("");
  return parseCityZonesOverview(res.data?.data);
}

export async function getCityZonesDetail(cityIbgeCode: string): Promise<CityZonesDetail> {
  const res = await api.get(`/${encodeURIComponent(cityIbgeCode)}`);
  return parseCityZonesDetail(res.data?.data);
}

export async function updateCityZoneSettings(cityIbgeCode: string, patch: CityZoneSettingsPatch): Promise<void> {
  await api.put(`/${encodeURIComponent(cityIbgeCode)}/settings`, patch);
}

export async function updateCityZone(
  zoneId: string,
  patch: { name?: string; description?: string; active?: boolean; sort?: number },
): Promise<void> {
  await api.patch(`/zones/${encodeURIComponent(zoneId)}`, patch);
}

export async function setUnitZone(cityIbgeCode: string, unitCode: string, zoneId: string): Promise<void> {
  await api.put(`/${encodeURIComponent(cityIbgeCode)}/units/${encodeURIComponent(unitCode)}`, { zoneId });
}

export async function setAlternativeDivision(cityIbgeCode: string, enable: boolean): Promise<void> {
  await api.post(`/${encodeURIComponent(cityIbgeCode)}/alternative`, { enable });
}

export async function setNeighbor(input: { zoneAId: string; zoneBId: string; present: boolean }): Promise<void> {
  await api.put("/neighbors", input);
}

/** Liga o grupo (id da tela de Grupos) a uma zona; sem `zoneId` volta a ser grupo da cidade toda. */
export async function setGroupZone(groupId: string, zoneId?: string): Promise<void> {
  await api.put(`/groups/${encodeURIComponent(groupId)}/zone`, zoneId ? { zoneId } : {});
}

export async function getZoneGroupName(
  zoneId: string,
  sequence?: number,
): Promise<{ name: string | null; labelError: string | null }> {
  const res = await api.get(`/zones/${encodeURIComponent(zoneId)}/group-name`, {
    params: sequence && sequence >= 2 ? { sequence } : {},
  });
  return { name: str(res.data?.data?.name), labelError: str(res.data?.data?.labelError) };
}

export async function createZoneGroup(input: {
  zoneId: string;
  /** A API ainda valida cidade e UF no corpo; com `zoneId` ela usa a cidade da zona. */
  city: string;
  uf: string;
  participants: string[];
  sequence?: number;
}): Promise<{ jid: string; name: string; participants: number | null }> {
  const res = await groupsApi.post("/groups", input);
  return res.data.data;
}

export async function lookupZone(params: {
  city: string;
  uf: string;
  latitude: number;
  longitude: number;
  precision: "ADDRESS" | "APPROXIMATE" | "CITY";
  neighborhood?: string;
}): Promise<ZoneLookupResult> {
  const res = await api.get("/lookup", { params });
  return parseZoneLookup(res.data?.data);
}

export async function getVacancyZonePreview(vacancyId: string): Promise<VacancyZonePreview | null> {
  const res = await barsAdminApi.get(`/vacancies/${encodeURIComponent(vacancyId)}/group-broadcasts/preview`);
  return parseVacancyZonePreview(res.data?.data);
}
