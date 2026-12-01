import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";
import { apiErrorOf } from "./api-error";

/**
 * "Endereços a conferir" e "Fixar no mapa" (lote da reunião de 01/12, item 7). Contrato da API:
 * `ledger-0112-api-b.md` (entrega B2, chave `ADMIN_ADDRESS_FIX_ENABLED`). Desligada, as duas rotas
 * novas dão 404 `FEATURE_DISABLED` e o PATCH da empresa volta só com `data` (a tela de hoje).
 */

const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

/** Nível do local da EMPRESA no mapa. Só os três `ADDRESS_*` servem ao início automático. */
export type ContractorLocationLevel =
  | "ADDRESS_PINNED"
  | "ADDRESS_CHECKED"
  | "ADDRESS_UNCHECKED"
  | "APPROXIMATE"
  | "CITY"
  | "NONE";

/** O local da empresa como a API lê (na lista, antes e depois de salvar ou fixar). */
export interface ContractorLocationView {
  latitude: number | null;
  longitude: number | null;
  precision: "ADDRESS" | "APPROXIMATE" | "CITY";
  level: ContractorLocationLevel;
  /** Texto pronto da API ("Endereço exato (conferido)", "Só o bairro", …). */
  label: string;
  /** Endereço exato (o que o início automático exige). */
  exact: boolean;
  checked: boolean;
  basis: string | null;
}

export type VacancyPlaceKind =
  | "OWN_ADDRESS"
  | "OWN_APPROXIMATE"
  | "OWN_CITY"
  | "OTHER_CITY_NO_PLACE"
  | "COMPANY_NO_PLACE"
  | "OTHER_STREET"
  | "COMPANY_ADDRESS"
  | "COMPANY_APPROXIMATE"
  | "COMPANY_CITY";

export interface UpcomingVacancyItem {
  id: string;
  contractorId: string;
  companyName: string | null;
  title: string;
  /** Início (UTC, ISO). A tela mostra em Brasília. */
  startTime: string;
  /** OPEN = aberta; CLOSED = já tem freelancer escolhido. */
  status: string;
  filled: boolean;
  /** Texto do endereço gravado na vaga (o que o freelancer lê). */
  address: string | null;
  place: { kind: VacancyPlaceKind; label: string; ownAddress: boolean; autoStartPossible: boolean };
}

/** Contagens das vagas próximas de UMA empresa. */
export interface UpcomingVacanciesStats {
  /** Vagas desta empresa a partir de agora, abertas ou preenchidas, ainda não iniciadas. */
  total: number;
  /** Das `total`, as que já têm freelancer escolhido. */
  filled: number;
  /** Das `total`, as que o sistema consegue iniciar sozinho (local = endereço exato). */
  autoStartPossible: number;
  /** `total` − `autoStartPossible`. */
  withoutAutoStart: number;
  /** Início da vaga próxima mais cedo (UTC, ISO); nulo sem vaga. */
  nextStartAt: string | null;
}

export interface ContractorUpcomingVacancies extends UpcomingVacanciesStats {
  /** No máximo 50, da mais cedo para a mais tarde. */
  items: UpcomingVacancyItem[];
  truncated: boolean;
}

export interface LocationIssueContractor {
  id: string;
  userId: string;
  companyName: string | null;
  /** Rede (organização com dono) quando a empresa é loja de uma rede. */
  networkName: string | null;
  address: {
    cep: string | null;
    street: string | null;
    number: string | null;
    neighborhood: string | null;
    city: string | null;
    uf: string | null;
    complement: string | null;
  };
  missingFields: Array<"CEP" | "STREET" | "NUMBER" | "CITY" | "UF">;
  /** "Falta: CEP, número" ou nulo. */
  missingFieldsLabel: string | null;
  /** Cidade e UF na lista de municípios do IBGE. `false` = o "Fixar no mapa" é recusado. */
  cityRecognized: boolean;
  location: ContractorLocationView;
  upcomingVacancies: UpcomingVacanciesStats;
}

export interface LocationIssuesSummary {
  activeContractors: number;
  contractorsWithoutExactAddress: number;
  contractorsWithoutExactAddressByLevel: { NONE: number; CITY: number; APPROXIMATE: number };
  contractorsWithUpcomingVacancies: number;
  contractorsWithUpcomingVacanciesWithoutExactAddress: number;
  upcomingVacancies: number;
  upcomingVacanciesWithoutAutoStart: number;
  upcomingVacanciesFilled: number;
  upcomingVacanciesFilledWithoutAutoStart: number;
  upcomingVacanciesWithOwnAddressWithoutAutoStart: number;
  /** Mais de 1000 vagas próximas: as contagens ficam parciais. */
  upcomingVacanciesTruncated: boolean;
}

export interface LocationIssuesView {
  generatedAt: string;
  summary: LocationIssuesSummary;
  contractors: {
    items: LocationIssueContractor[];
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  vacancies: { items: UpcomingVacancyItem[]; total: number };
}

export interface PinContractorLocationBody {
  latitude: number;
  longitude: number;
  /** De 5 a 500 letras; fica registrado com quem fixou. */
  reason: string;
}

export interface PinContractorLocationResult {
  contractorId: string;
  before: ContractorLocationView;
  after: ContractorLocationView;
  review: {
    id: string;
    verdict: "UPGRADED" | "MOVED" | "CONFIRMED" | "DOWNGRADED";
    /** Distância entre o local de antes e o fixado, em metros; nula sem local antes. */
    movedMeters: number | null;
    actorAdminId: string;
    reason: string;
    createdAt: string;
  };
  upcomingVacancies: ContractorUpcomingVacancies | null;
}

/** O `location` que o PATCH da empresa devolve ao lado de `data` (só com a chave). */
export interface ContractorSaveLocation {
  before: ContractorLocationView;
  after: ContractorLocationView;
  changed: boolean;
  upcomingVacancies: ContractorUpcomingVacancies | null;
}

/**
 * A função está ligada na API? 404 (API anterior, sem a rota) ou qualquer falha = desligada:
 * o menu esconde o item e a página mostra o aviso, nunca um erro.
 */
export async function getAddressReviewEnabled(signal?: AbortSignal): Promise<boolean> {
  try {
    const res = await adminApi.get<{ data: { enabled: boolean } }>("/location-issues/status", {
      signal,
    });
    return res.data?.data?.enabled === true;
  } catch (err) {
    if (apiErrorOf(err).status === 404) return false;
    throw err;
  }
}

export async function getLocationIssues(
  params: { page: number; pageSize?: number },
  signal?: AbortSignal,
): Promise<LocationIssuesView> {
  const res = await adminApi.get<{ data: LocationIssuesView }>("/location-issues", {
    signal,
    params: { page: params.page, ...(params.pageSize ? { pageSize: params.pageSize } : {}) },
  });
  return res.data.data;
}

export async function pinContractorLocation(
  contractorId: string,
  body: PinContractorLocationBody,
): Promise<PinContractorLocationResult> {
  const res = await adminApi.post<{ data: PinContractorLocationResult }>(
    `/contractors/${encodeURIComponent(contractorId)}/location`,
    body,
  );
  return res.data.data;
}
