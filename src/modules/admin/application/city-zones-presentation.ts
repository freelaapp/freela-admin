import type {
  CitySettings,
  CityZone,
  CityZoneUnit,
  CityZoneSettingsPatch,
  LegacyCityGroupsMode,
  LookupBasis,
} from "../infrastructure/city-zones-api";

/** Nome da aba na URL (?aba=zonas). A aba só existe quando a API diz que a chave está ligada. */
export const ZONES_TAB = "zonas";

// ─── Parâmetros do escalonamento ─────────────────────────────────────────────

export interface ZoneSettingsForm {
  borderKm: string;
  escalationMinutes: string;
  cityWideMinutes: string;
  minLeadMinutes: string;
  legacyCityGroupsMode: LegacyCityGroupsMode;
}

export function settingsToForm(s: CitySettings): ZoneSettingsForm {
  return {
    borderKm: String(s.borderKm),
    escalationMinutes: String(s.escalationMinutes),
    cityWideMinutes: String(s.cityWideMinutes),
    minLeadMinutes: String(s.minLeadMinutes),
    legacyCityGroupsMode: s.legacyCityGroupsMode,
  };
}

const toNumber = (v: string): number => (v.trim() === "" ? Number.NaN : Number(v.trim().replace(",", ".")));

/** Mesmos limites da API (a API valida de novo): borda 0 a 3 km; vizinhas 1 a 60; cidade 2 a 90 e maior que as vizinhas; corte 0 a 1440. */
export function validateZoneSettings(f: ZoneSettingsForm): { patch: CityZoneSettingsPatch | null; errors: string[] } {
  const border = toNumber(f.borderKm);
  const esc = toNumber(f.escalationMinutes);
  const city = toNumber(f.cityWideMinutes);
  const lead = toNumber(f.minLeadMinutes);
  const errors: string[] = [];
  if (!Number.isFinite(border) || border < 0 || border > 3) errors.push("A faixa de divisa vai de 0 a 3 km.");
  if (!Number.isInteger(esc) || esc < 1 || esc > 60) errors.push("O prazo das zonas vizinhas vai de 1 a 60 minutos.");
  if (!Number.isInteger(city) || city < 2 || city > 90) errors.push("O prazo da cidade toda vai de 2 a 90 minutos.");
  if (Number.isInteger(esc) && Number.isInteger(city) && city <= esc) {
    errors.push("A cidade toda tem de sair depois das zonas vizinhas (prazo maior).");
  }
  if (!Number.isInteger(lead) || lead < 0 || lead > 1440) errors.push("O corte de vaga em cima da hora vai de 0 a 1440 minutos.");
  if (errors.length) return { patch: null, errors };
  return {
    patch: {
      borderKm: border,
      escalationMinutes: esc,
      cityWideMinutes: city,
      minLeadMinutes: lead,
      legacyCityGroupsMode: f.legacyCityGroupsMode,
    },
    errors: [],
  };
}

export const LEGACY_MODE_LABELS: Record<LegacyCityGroupsMode, string> = {
  ALL: "Recebem junto com a zona da vaga (como hoje)",
  LAST_STAGE: "Só na última etapa (cidade toda)",
  NONE: "Não recebem mais vagas",
};

/** O que muda ao ligar/desligar a zona da cidade; aparece antes de confirmar. */
export function toggleZonesWarning(cityName: string, turningOn: boolean, s: CitySettings): string[] {
  if (turningOn) {
    return [
      `As vagas de ${cityName} deixam de ir para a cidade toda de uma vez.`,
      `Primeiro vão aos grupos da zona da vaga (e das zonas na divisa, até ${s.borderKm} km). Se a vaga seguir aberta e sem candidato, as zonas vizinhas recebem ${s.escalationMinutes} min depois da publicação e a cidade toda ${s.cityWideMinutes} min depois.`,
      `Vaga que começa em menos de ${s.minLeadMinutes} min sai para todos de uma vez.`,
      `Os grupos antigos da cidade: ${LEGACY_MODE_LABELS[s.legacyCityGroupsMode].toLowerCase()}.`,
      "Vagas que já saíram não mudam.",
    ];
  }
  return [
    `As vagas de ${cityName} voltam a ir para os grupos da cidade toda de uma vez, como antes das zonas.`,
    "Os grupos de zona deixam de receber vaga por zona (ficam cadastrados). Vagas que já saíram não mudam.",
  ];
}

/** Resumo em frases das etapas, para quem não é técnico. */
export function stagesSummary(s: CitySettings): string[] {
  return [
    "Etapa 1 (na hora): grupos da zona da vaga e das zonas na divisa.",
    `Etapa 2 (${s.escalationMinutes} min depois da publicação): zonas vizinhas. Só sai se a vaga segue aberta e sem candidato.`,
    `Etapa 3 (${s.cityWideMinutes} min depois da publicação): o resto da cidade. Mesma condição.`,
    `Vaga que começa em menos de ${s.minLeadMinutes} min sai para todos de uma vez.`,
  ];
}

// ─── Zonas e distritos ───────────────────────────────────────────────────────

export interface ZoneRow {
  zone: CityZone;
  units: CityZoneUnit[];
}

/** Zonas em ordem de `sort`/código, cada uma com seus distritos (ordem alfabética). */
export function groupUnitsByZone(zones: CityZone[], units: CityZoneUnit[]): ZoneRow[] {
  const byName = (a: CityZoneUnit, b: CityZoneUnit) => a.unitName.localeCompare(b.unitName, "pt-BR");
  return [...zones]
    .sort((a, b) => a.sort - b.sort || a.code - b.code)
    .map((zone) => ({ zone, units: units.filter((u) => u.zoneId === zone.id).sort(byName) }));
}

export function unitsCountLabel(n: number): string {
  return n === 1 ? "1 distrito" : `${n} distritos`;
}

export function groupsCountLabel(n: number): string {
  return n === 0 ? "nenhum grupo" : n === 1 ? "1 grupo" : `${n} grupos`;
}

export const ZONE_LABEL_HELP =
  "Nome curto, de 2 a 60 letras, sem número no fim, sem palavra de 2 letras no fim e sem “#” ou “ - ”: ele vira parte do nome do grupo.";

// ─── Conferência "onde cai" ──────────────────────────────────────────────────

export const LOOKUP_BASIS_LABELS: Record<LookupBasis, string> = {
  POINT: "O ponto está dentro de um distrito.",
  POINT_NEAREST: "O ponto ficou fora dos limites; valeu o distrito mais próximo (até 1 km).",
  NEIGHBORHOOD: "Sem ponto exato; valeu o bairro do endereço.",
  NONE: "Não deu para achar a zona: a vaga iria para a cidade toda.",
};

export function stageLabel(stage: number): string {
  return stage <= 0 ? "Etapa 1 (na hora)" : stage === 1 ? "Etapa 2 (zonas vizinhas)" : "Etapa 3 (cidade toda)";
}

export function stageDelayText(delayMinutes: number, groups: number): string {
  const when = delayMinutes <= 0 ? "na hora" : `${delayMinutes} min depois da publicação`;
  return `${when}, para ${groupsCountLabel(groups)}`;
}

/** Valores digitados de latitude/longitude (vírgula ou ponto). `null` = inválido. */
export function parseCoordinate(raw: string, kind: "lat" | "lng"): number | null {
  const n = toNumber(raw);
  if (!Number.isFinite(n)) return null;
  const limit = kind === "lat" ? 90 : 180;
  return Math.abs(n) <= limit ? n : null;
}

/** Texto do aviso quando um grupo vira "de zona": o que a ligação faz. */
export function linkGroupEffect(zoneName: string | null): string {
  return zoneName
    ? `Este grupo passa a receber as vagas da zona "${zoneName}" (e das zonas na divisa), só se a cidade estiver com as zonas ligadas.`
    : "Este grupo volta a ser da cidade toda.";
}

const fold = (v: string | null | undefined) =>
  (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Grupos de cidade que podem ser ligados a uma zona: só os da MESMA cidade e UF da zona. Um grupo de Campinas
 * ligado a uma zona de São Paulo faria a tela mostrar a zona coberta (e sumir o alerta) enquanto o disparo
 * seguiria tratando o grupo como de Campinas.
 */
export function groupsLinkableToZone<T extends { kind: string; uf: string | null; city: string | null }>(
  groups: T[],
  settings: Pick<CitySettings, "uf" | "cityName">,
): T[] {
  return groups.filter((g) => g.kind === "CITY" && g.uf === settings.uf && fold(g.city) === fold(settings.cityName));
}
