import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type {
  ContractorLocationView,
  ContractorSaveLocation,
  ContractorUpcomingVacancies,
  LocationIssueContractor,
  LocationIssuesSummary,
  PinContractorLocationResult,
  UpcomingVacanciesStats,
  UpcomingVacancyItem,
} from "@/modules/admin/infrastructure/address-review-api";
import { dayHourLabel } from "./support-queue-presentation";
import { distanceLabel } from "./start-location-presentation";

/**
 * Textos de "Endereços a conferir" e "Fixar no mapa" (lote de 01/12, item 7). Puro (sem React).
 * Regras da tela: português simples, sem a palavra "ponto" (usar "local no mapa"); todo número diz
 * o que é e de onde vem.
 */

export const DISABLED_NOTICE =
  "A função “Endereços a conferir” ainda não foi ligada. Quando for ligada, esta página mostra as empresas sem endereço exato no mapa e as vagas próximas que o sistema não consegue iniciar sozinho.";

/** O que é "endereço exato" e por que importa (fica no topo da página). */
export const EXACT_ADDRESS_EXPLAINER = {
  what: "Endereço exato é o local da empresa no mapa achado pela rua e pelo número (ou fixado no mapa pelo Admin). “Só o bairro” e “Só a cidade” querem dizer que o mapa achou só o centro do bairro ou da cidade.",
  why: "O início automático pela localização do freelancer só funciona com o endereço exato: com o centro do bairro ou da cidade, o sistema não sabe se a pessoa chegou na porta da empresa. Sem ele, o serviço não começa sozinho.",
  how: "Para corrigir: “Corrigir endereço” abre o “Editar Empresa” (confira o CEP e o número); se o mapa ainda não achar, “Fixar no mapa” deixa você pôr o local certo à mão.",
} as const;

export const PIN_ONLY_ADMIN_NOTE =
  "“Fixar no mapa” é só para administrador (ADMIN ou SUPER_ADMIN): o local fixado passa a valer para o início automático e para o pagamento.";

const LEVEL_LABEL_FALLBACK: Record<string, string> = {
  ADDRESS_PINNED: "Endereço exato (fixado no mapa pelo Admin)",
  ADDRESS_CHECKED: "Endereço exato (conferido)",
  ADDRESS_UNCHECKED: "Endereço exato (sem conferência)",
  APPROXIMATE: "Só o bairro",
  CITY: "Só a cidade",
  NONE: "Sem local no mapa",
};

/** Rótulo do nível: o da API, ou o nosso se vier vazio. */
export function levelLabel(location: Pick<ContractorLocationView, "level" | "label">): string {
  return location.label?.trim() || LEVEL_LABEL_FALLBACK[location.level] || "Local desconhecido";
}

export type LevelTone = "ok" | "warn" | "bad";

/** Cor do selo: exato = verde; só o bairro = âmbar; só a cidade e sem local = vermelho. */
export function levelTone(location: Pick<ContractorLocationView, "level" | "exact">): LevelTone {
  if (location.exact) return "ok";
  return location.level === "APPROXIMATE" ? "warn" : "bad";
}

/** "Hoje às 19h30", "amanhã às 8h", "qua 02/12 às 19h30" (Brasília). */
export function startLabel(iso: string | null | undefined, now: Date = new Date()): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return dayHourLabel(at, now);
}

export interface SummaryCard {
  key: string;
  title: string;
  value: string;
  /** O que o número é (a conta). */
  detail: string;
}

/** Fonte de todos os números do topo (a mesma leitura da lista). */
export function summarySource(generatedAt: string | null | undefined, now: Date = new Date()): string {
  const when = startLabel(generatedAt ?? null, now);
  return `Fonte: cadastro das empresas ativas e das vagas, lido na hora${when ? ` (${when})` : ""}. “Vaga próxima” = vaga aberta ou já com freelancer escolhido, com início a partir de agora e ainda não iniciada.`;
}

export function summaryCards(summary: LocationIssuesSummary): SummaryCard[] {
  const s = summary;
  const by = s.contractorsWithoutExactAddressByLevel ?? { NONE: 0, CITY: 0, APPROXIMATE: 0 };
  return [
    {
      key: "companies-upcoming",
      title: "Empresas com vaga próxima e sem endereço exato",
      value: `${s.contractorsWithUpcomingVacanciesWithoutExactAddress} de ${s.contractorsWithUpcomingVacancies}`,
      detail: `${s.contractorsWithUpcomingVacanciesWithoutExactAddress} empresas sem endereço exato no mapa, entre as ${s.contractorsWithUpcomingVacancies} empresas que têm vaga próxima. São as primeiras da lista abaixo.`,
    },
    {
      key: "vacancies-without-auto-start",
      title: "Vagas próximas sem início automático",
      value: `${s.upcomingVacanciesWithoutAutoStart} de ${s.upcomingVacancies}`,
      detail: `${s.upcomingVacanciesWithoutAutoStart} vagas em que o sistema não consegue iniciar o serviço sozinho, porque o local que ele lê (o da empresa ou o endereço próprio da vaga) não é o endereço exato, de ${s.upcomingVacancies} vagas próximas. Já com freelancer escolhido: ${s.upcomingVacanciesFilledWithoutAutoStart} de ${s.upcomingVacanciesFilled}.`,
    },
    {
      key: "companies-not-exact",
      title: "Empresas sem endereço exato no mapa",
      value: `${s.contractorsWithoutExactAddress} de ${s.activeContractors}`,
      detail: `${s.contractorsWithoutExactAddress} de ${s.activeContractors} empresas ativas. Conta: ${by.NONE} sem local no mapa + ${by.CITY} só a cidade + ${by.APPROXIMATE} só o bairro = ${by.NONE + by.CITY + by.APPROXIMATE}.`,
    },
    {
      key: "vacancies-own-address",
      title: "Vagas com endereço próprio sem endereço exato",
      value: String(s.upcomingVacanciesWithOwnAddressWithoutAutoStart),
      detail: `Vagas próximas com endereço diferente do da empresa e sem endereço exato no mapa: corrigir a empresa não muda estas. Estão na lista no fim da página.`,
    },
  ];
}

export const TRUNCATED_WARNING =
  "Há mais de 1.000 vagas próximas: os números do topo e das empresas contam só as 1.000 primeiras (as de início mais cedo).";

/** "Mostrando 1–30 de 118 · página 1 de 4". */
export function pageRangeText(page: number, pageSize: number, total: number, totalPages: number): string {
  if (total === 0) return "Nenhuma empresa ativa sem endereço exato no mapa.";
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return `Mostrando ${from}–${to} de ${total} empresas · página ${page} de ${totalPages}. Primeiro as que têm vaga próxima (a mais cedo primeiro); depois sem local no mapa, só a cidade e só o bairro.`;
}

export function addressLine(address: LocationIssueContractor["address"]): string {
  const clean = (v: string | null | undefined) => {
    const t = (v ?? "").trim();
    return t && t !== "-" ? t : "";
  };
  const street = [clean(address.street), clean(address.number)].filter(Boolean).join(", ");
  const cityUf = [clean(address.city), clean(address.uf)].filter(Boolean).join("/");
  const parts = [street, clean(address.complement), clean(address.neighborhood), cityUf, clean(address.cep)];
  const text = parts.filter(Boolean).join(" · ");
  return text || "Endereço em branco no cadastro";
}

export const CITY_NOT_RECOGNIZED_TEXT =
  "A cidade ou a UF do cadastro não está na lista de municípios do IBGE: corrija em “Corrigir endereço” antes de fixar no mapa.";

/** As linhas de vagas próximas de uma empresa, com a conta. */
export function upcomingStatsLines(
  stats: UpcomingVacanciesStats,
  now: Date = new Date(),
): { headline: string; detail: string | null } {
  if (!stats || stats.total === 0) {
    return { headline: "Sem vaga próxima", detail: null };
  }
  const next = startLabel(stats.nextStartAt, now);
  return {
    headline: `Vagas próximas sem início automático: ${stats.withoutAutoStart} de ${stats.total}`,
    detail: `${stats.total} = vagas desta empresa a partir de agora, ainda não iniciadas (${stats.filled} já com freelancer escolhido); ${stats.withoutAutoStart} = as que o sistema não consegue iniciar sozinho porque o local não é o endereço exato.${next ? ` Próxima vaga: ${next}.` : ""}`,
  };
}

export function vacancyStatusText(v: Pick<UpcomingVacancyItem, "filled">): string {
  return v.filled ? "Já tem freelancer escolhido" : "Aberta";
}

export const OWN_ADDRESS_VACANCIES_NOTE =
  "Cada vaga abaixo tem endereço próprio (diferente do da empresa), então corrigir a empresa não muda o local dela. Editar o endereço da vaga pelo Admin ainda não existe: fale com a empresa.";

// ─── Resultado do "Editar Empresa" ──────────────────────────────────────────

export interface SaveLocationResultView {
  tone: "ok" | "warn";
  headline: string;
  before: string;
  after: string;
  /** O que fazer agora quando o local ainda não é o endereço exato. */
  nextStep: string | null;
  vacancies: string | null;
  vacanciesDetail: string | null;
}

/**
 * O que mostrar depois do "Salvar alterações" com a chave ligada. Com `changed: true`, o mapa achou
 * algo novo: "Achamos o endereço exato no mapa" / "Só achamos o bairro" / "Só achamos a cidade".
 * Com `changed: false`, o local é o mesmo de antes (não dizemos que achamos nada). Sempre que o
 * local não é exato, o próximo passo aparece.
 */
export function saveLocationResult(location: ContractorSaveLocation): SaveLocationResultView {
  const { before, after, changed } = location;
  let headline: string;
  if (changed) {
    if (after.exact) headline = "Achamos o endereço exato no mapa";
    else if (after.level === "APPROXIMATE") headline = "Só achamos o bairro";
    else if (after.level === "CITY") headline = "Só achamos a cidade";
    else headline = "Não achamos o endereço no mapa";
  } else {
    headline = `O local no mapa não mudou: ${levelLabel(after)}`;
  }
  const vac = location.upcomingVacancies;
  return {
    tone: after.exact ? "ok" : "warn",
    headline,
    before: `Antes: ${levelLabel(before)}`,
    after: `Depois: ${levelLabel(after)}`,
    nextStep: after.exact
      ? null
      : "Confira o CEP e o número da empresa, ou fixe o local no mapa. Sem o endereço exato, o sistema não inicia o serviço sozinho.",
    ...vacanciesAfterText(vac, "salvo"),
  };
}

function vacanciesAfterText(
  vac: ContractorUpcomingVacancies | null | undefined,
  what: "salvo" | "fixado",
): { vacancies: string | null; vacanciesDetail: string | null } {
  if (!vac) {
    return {
      vacancies: `Não deu para ler as vagas próximas agora. O local já foi ${what}; toque em Atualizar na lista.`,
      vacanciesDetail: null,
    };
  }
  if (vac.total === 0) return { vacancies: "Esta empresa não tem vaga próxima.", vacanciesDetail: null };
  return {
    vacancies: `Vagas próximas que o sistema consegue iniciar sozinho: ${vac.autoStartPossible} de ${vac.total}`,
    vacanciesDetail: `${vac.total} = vagas desta empresa a partir de agora, ainda não iniciadas; ${vac.autoStartPossible} = as que o sistema consegue iniciar sozinho (o local que ele lê é o endereço exato); ${vac.withoutAutoStart} = as que ainda não (o motivo de cada uma está abaixo).`,
  };
}

/** As vagas da empresa que continuam sem início automático (para listar no resultado). */
export function vacanciesStillWithout(vac: ContractorUpcomingVacancies | null | undefined): UpcomingVacancyItem[] {
  return (vac?.items ?? []).filter((v) => !v.place.autoStartPossible);
}

// ─── Fixar no mapa ──────────────────────────────────────────────────────────

export const PIN_REASON_MIN = 5;
export const PIN_REASON_MAX = 500;
/** Acima disto (do local de hoje até o novo), a tela pede uma confirmação a mais. */
export const PIN_CONFIRM_DISTANCE_METERS = 2000;
/** Sem local nenhum, o mapa abre na região de Campinas e São Paulo (a mesma do mapa do Admin). */
export const PIN_DEFAULT_CENTER = { latitude: -23.0, longitude: -46.9 } as const;

export const PIN_WARNING =
  "O local fixado passa a valer como endereço exato: o sistema usa ele para iniciar o serviço sozinho quando o freelancer chega e para o pagamento quando a empresa não responde. Fixe só com certeza (por exemplo, conferido com a empresa por telefone).";

export function pinReason(raw: string): { reason: string; valid: boolean } {
  const reason = raw.trim();
  return { reason, valid: reason.length >= PIN_REASON_MIN && reason.length <= PIN_REASON_MAX };
}

export const PIN_REASON_ERROR = `Escreva o motivo: de ${PIN_REASON_MIN} a ${PIN_REASON_MAX} letras. Ele fica registrado com o seu nome.`;

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Distância em linha reta, em metros (fórmula de haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Lê "latitude, longitude" colado (o formato do Google Maps: "-23.55052, -46.63331"). Também
 * aceita espaço entre os dois e, com ";" no meio, a vírgula decimal ("-23,5505; -46,6333").
 * Fora dos limites ou ilegível = nulo.
 */
export function parseLatLng(text: string): LatLng | null {
  const t = text.trim();
  if (!t) return null;
  let lat: number;
  let lng: number;
  if (t.includes(";")) {
    const parts = t.split(";").map((p) => p.trim().replace(",", "."));
    if (parts.length !== 2) return null;
    lat = Number(parts[0]);
    lng = Number(parts[1]);
  } else {
    const m = t.match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    lat = Number(m[1]);
    lng = Number(m[2]);
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { latitude: lat, longitude: lng };
}

export function coordsText(p: LatLng): string {
  return `${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}`;
}

/** Onde o pino começa e o aviso de por que ele precisa ser movido. */
export function pinStart(location: ContractorLocationView): {
  point: LatLng;
  note: string;
  hasOld: boolean;
  /** Zoom inicial: mais perto quanto mais preciso o local de hoje. */
  zoom: number;
} {
  if (location.latitude != null && location.longitude != null) {
    return {
      point: { latitude: location.latitude, longitude: location.longitude },
      zoom: location.exact ? 17 : location.level === "APPROXIMATE" ? 15 : 13,
      note: `O pino começa no local de hoje (${levelLabel(location)}), que não é o endereço exato. Arraste o pino até a porta da empresa, toque no lugar certo do mapa ou cole a latitude e a longitude.`,
      hasOld: true,
    };
  }
  return {
    point: { ...PIN_DEFAULT_CENTER },
    zoom: 10,
    note: "A empresa ainda não tem local no mapa. Ache a porta da empresa e toque nela (ou arraste o pino), ou cole a latitude e a longitude.",
    hasOld: false,
  };
}

/** "A 1,2 km do local de hoje" (ou nulo quando a empresa não tinha local). */
export function movedText(meters: number | null): string {
  if (meters == null) return "A empresa não tinha local no mapa antes.";
  return `Distância do local de antes até o novo: ${distanceLabel(meters)} (em linha reta).`;
}

export function pinResultView(
  result: PinContractorLocationResult,
  who: string,
  now: Date = new Date(),
): {
  headline: string;
  before: string;
  after: string;
  moved: string;
  record: string;
  vacancies: string | null;
  vacanciesDetail: string | null;
} {
  const when = startLabel(result.review.createdAt, now) ?? "agora";
  return {
    headline: "Local fixado: endereço exato.",
    before: `Antes: ${levelLabel(result.before)}`,
    after: `Depois: ${levelLabel(result.after)}`,
    moved: movedText(result.review.movedMeters),
    record: `Registrado: fixado por ${who} ${when}. Motivo: “${result.review.reason}”.`,
    ...pinVacancies(result.upcomingVacancies),
  };
}

function pinVacancies(vac: ContractorUpcomingVacancies | null): {
  vacancies: string | null;
  vacanciesDetail: string | null;
} {
  if (!vac) {
    return {
      vacancies: "Não deu para ler as vagas próximas agora. O local já foi fixado; toque em Atualizar na lista.",
      vacanciesDetail: null,
    };
  }
  if (vac.total === 0) return { vacancies: "Esta empresa não tem vaga próxima.", vacanciesDetail: null };
  return {
    vacancies: `Vagas próximas que agora podem iniciar sozinhas: ${vac.autoStartPossible} de ${vac.total}`,
    vacanciesDetail: `${vac.total} = vagas desta empresa a partir de agora, ainda não iniciadas; ${vac.autoStartPossible} = as que usam o local da empresa (agora exato) ou têm endereço próprio exato.${vac.withoutAutoStart > 0 ? ` As outras ${vac.withoutAutoStart} têm endereço próprio não exato (ou em outra rua) e não mudam com o pino; o motivo de cada uma está abaixo.` : ""}`,
  };
}

/**
 * Erro do "Fixar no mapa" em português, pelo `code` (o 400 de validação da API vem em inglês).
 * Nos 422 a API já manda a frase pronta, com a cidade e a distância: usamos a dela.
 * `stop`: repetir não adianta (permissão, empresa sumiu, função desligada).
 */
export function pinErrorText(err: unknown): { text: string; stop: boolean; field: "reason" | null } {
  const e = apiErrorOf(err);
  if (e.code === "PIN_REASON_REQUIRED" || (e.status === 400 && !e.code)) {
    return { text: PIN_REASON_ERROR, stop: false, field: "reason" };
  }
  if (e.status === 400) {
    return {
      text: "A API recusou os dados do pino. Confira o local e o motivo e tente de novo.",
      stop: false,
      field: null,
    };
  }
  switch (e.code) {
    case "FORBIDDEN_ROLE":
      return {
        text: "Só administrador ativo (ADMIN ou SUPER_ADMIN) fixa o local de uma empresa no mapa. Nada foi gravado.",
        stop: true,
        field: null,
      };
    case "FEATURE_DISABLED":
      return {
        text: "A função “Endereços a conferir” foi desligada agora. Nada foi gravado.",
        stop: true,
        field: null,
      };
    case "CONTRACTOR_NOT_FOUND":
      return { text: "Não achamos esta empresa. Nada foi gravado. Feche e toque em Atualizar.", stop: true, field: null };
    case "PIN_OUTSIDE_BRAZIL":
      return {
        text: e.message || "Esse local fica fora do Brasil. Confira a latitude e a longitude (podem estar trocadas).",
        stop: false,
        field: null,
      };
    case "CONTRACTOR_CITY_UNKNOWN":
      return {
        text: e.message || CITY_NOT_RECOGNIZED_TEXT,
        stop: true,
        field: null,
      };
    case "PIN_FAR_FROM_CITY": {
      const km = typeof e.extra.distanceKm === "number" ? `${String(e.extra.distanceKm).replace(".", ",")} km` : null;
      return {
        text:
          e.message ||
          `Esse local fica longe demais da cidade do cadastro da empresa${km ? ` (${km} do centro)` : ""}. Confira o local ou corrija a cidade.`,
        stop: false,
        field: null,
      };
    }
  }
  if (e.status === 403) {
    return {
      text: "Você não tem permissão para fixar local de empresa (permissão de Empresas). Nada foi gravado.",
      stop: true,
      field: null,
    };
  }
  if (e.status === 404) {
    return { text: "Não achamos esta empresa. Nada foi gravado. Feche e toque em Atualizar.", stop: true, field: null };
  }
  return {
    text: "Não foi possível fixar o local agora. Nada foi gravado. Tente de novo em instantes.",
    stop: false,
    field: null,
  };
}

/** A lista deu 404 de função desligada (a chave foi desligada depois do status). */
export function isFeatureDisabledError(err: unknown): boolean {
  const e = apiErrorOf(err);
  return e.status === 404 && (e.code === "FEATURE_DISABLED" || e.code === null);
}
