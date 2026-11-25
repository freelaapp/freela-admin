import { apiErrorOf } from "../infrastructure/api-error";
import type {
  AnyRotationView,
  EmployerGroup,
  ReportItem,
  RotationLimitDetails,
  RotationMode,
  RotationOutItem,
  RotationReportStatus,
  RotationSummary,
  RotationView,
  RotationWindowKind,
  WindowCount,
} from "../infrastructure/rotation-api";

/**
 * Textos do rodízio no Admin (F3 do risco trabalhista, E6; `ux-f3-f4.md` §1.7, §3.1 a §3.4).
 * Puro (sem React). Regras: o front NUNCA calcula limite, aviso (75%) nem "volta a partir de":
 * tudo vem da API. Datas `AAAA-MM-DD` são dias civis e nunca passam por formatador de Brasília
 * (que daria o dia anterior): aqui só se corta a string.
 */

const SP_TZ = "America/Sao_Paulo";
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const RELEASE_REASON_MIN = 10;
export const RELEASE_REASON_MAX = 500;
/** Da data de hoje até hoje + 30 (P11). */
export const RELEASE_MAX_DAYS = 30;
export const RELEASE_MAX_EXTRA = 3;

/** A chave da API está desligada (404 `FEATURE_DISABLED`). */
export function isRotationDisabled(error: unknown): boolean {
  const e = apiErrorOf(error);
  return e.status === 404 && e.code === "FEATURE_DISABLED";
}

/** "2026-12-09" → "09/12". */
export function formatDayMonth(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  return m ? `${m[3]}/${m[2]}` : "";
}

/** "2026-12-09" → "ter 09/12" (o dia da semana do próprio dia civil, em UTC). */
export function formatDayWeek(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  if (!m) return "";
  const weekday = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
  return `${WEEKDAYS[weekday]} ${m[3]}/${m[2]}`;
}

/** "2026-12-09" → "09/12/2026". */
export function formatDayFull(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** O dia de HOJE em Brasília ("AAAA-MM-DD"), não o dia UTC. */
export function brasiliaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Soma dias a um dia civil ("AAAA-MM-DD"), em UTC. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + n * 86_400_000).toISOString().slice(0, 10);
}

/** O último dia que o diálogo aceita em "Vale até": hoje + 30. */
export function releaseMaxDay(today: string = brasiliaToday()): string {
  return addDays(today, RELEASE_MAX_DAYS);
}

/** Letras do motivo como o banco conta (pontos de código, não unidades UTF-16). */
export function reasonLength(reason: string): number {
  return Array.from(reason.trim()).length;
}

export function validateReleaseInput(
  input: { extraShifts: number; validUntil: string; reason: string },
  today: string = brasiliaToday(),
): { extraShifts?: string; validUntil?: string; reason?: string } {
  const errors: { extraShifts?: string; validUntil?: string; reason?: string } = {};
  if (!Number.isInteger(input.extraShifts) || input.extraShifts < 1 || input.extraShifts > RELEASE_MAX_EXTRA) {
    errors.extraShifts = "Escolha de 1 a 3 turnos a mais.";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.validUntil) || input.validUntil < today || input.validUntil > releaseMaxDay(today)) {
    errors.validUntil = `Escolha uma data até ${formatDayMonth(releaseMaxDay(today))}.`;
  }
  const length = reasonLength(input.reason);
  if (length < RELEASE_REASON_MIN || length > RELEASE_REASON_MAX) {
    errors.reason = "Conte o motivo em pelo menos 10 letras.";
  }
  return errors;
}

/** Erros do servidor (`fields`) por campo, com o texto do desenho quando a API não manda um. */
export function releaseServerErrors(error: unknown): {
  extraShifts?: string;
  validUntil?: string;
  reason?: string;
} {
  const e = apiErrorOf(error);
  const fields = (e.extra.fields ?? {}) as Record<string, unknown>;
  const text = (k: string) => (typeof fields[k] === "string" && fields[k] ? (fields[k] as string) : undefined);
  return { extraShifts: text("extraShifts"), validUntil: text("validUntil"), reason: text("reason") };
}

const COUNT_KEYS = ["used", "withThis", "limit", "days"] as const;

function isWindowCount(value: unknown): value is WindowCount {
  if (!value || typeof value !== "object") return false;
  const o = value as Record<string, unknown>;
  return COUNT_KEYS.every((k) => typeof o[k] === "number" && Number.isFinite(o[k]));
}

/**
 * A janela que o veredito cita: a que barra/avisa, ou a longa. À prova de forma: lê a
 * `RotationView` (`short`/`long`) e a forma mínima da prévia do "Convidar compatíveis" (os quatro
 * números soltos). Outra forma (por exemplo, a da empresa, sem `used`) dá `null` e quem chama não
 * mostra nada: o front nunca completa número que a API não mandou.
 */
export function windowCount(view: AnyRotationView | null | undefined): WindowCount | null {
  if (!view || typeof view !== "object") return null;
  const v = view as Partial<RotationView> & Partial<WindowCount>;
  const nested = v.window === "SHORT" ? v.short : v.long;
  if (isWindowCount(nested)) return nested;
  if (isWindowCount(v)) return { used: v.used, withThis: v.withThis, limit: v.limit, days: v.days };
  return null;
}

/** O grupo da empresa do `rotation`, quando a forma o traz (a da prévia dos compatíveis não traz). */
export function employerGroupOf(rotation: AnyRotationView | null | undefined): EmployerGroup | null {
  if (!rotation || typeof rotation !== "object" || !("employerGroup" in rotation)) return null;
  return rotation.employerGroup ?? null;
}

export type RotationBadgeTone = "shadow" | "warn" | "blocked" | "released";

export interface RotationBadge {
  tone: RotationBadgeTone;
  /** O texto do selo, inteiro. */
  text: string;
  /** A linha fica desligada (só `ENFORCE` e `decision = BLOCK`). */
  disabled: boolean;
  /** Mostra o link "Liberar com motivo" (só no `ENFORCE`, quando barra). */
  canRelease: boolean;
}

function comeBack(availableFrom: string | null): string {
  return availableFrom ? ` · pode voltar a partir de ${formatDayMonth(availableFrom)}` : "";
}

/** "Liberada por Ana: "motivo"" (quem liberou e por quê). */
export function releasedLine(release: NonNullable<RotationView["release"]>): string {
  const by = release.byName ? ` por ${release.byName}` : "";
  const why = release.reason ? `: "${release.reason}"` : "";
  return `Liberada${by}${why}`;
}

/**
 * O selo da pessoa na lista do Admin (`ux-f3-f4` §1.7). `null` = nada a mostrar (a linha fica como
 * era). `SHADOW` só mostra o que barraria, em cinza e sem travar; `ENFORCE` mostra perto, no limite
 * (linha desligada) e a liberação usada.
 * À prova de forma: sem o `mode` das formas do Admin (a forma da empresa não o traz) ou sem os
 * números da janela, devolve `null` em vez de quebrar a página.
 */
export function rotationBadge(rotation: AnyRotationView | null | undefined): RotationBadge | null {
  if (!rotation || typeof rotation !== "object") return null;
  if (rotation.mode !== "SHADOW" && rotation.mode !== "ENFORCE") return null;
  const c = windowCount(rotation);
  if (!c) return null;
  const level = "level" in rotation ? rotation.level : undefined;
  const release = "release" in rotation ? rotation.release : null;
  if (rotation.mode === "SHADOW") {
    if (rotation.decision !== "BLOCK") return null;
    return {
      tone: "shadow",
      text: `Passaria do limite: com esta vaga, seriam ${c.withThis} turnos em ${c.days} dias (limite ${c.limit}; só contando)`,
      disabled: false,
      canRelease: false,
    };
  }
  if (rotation.decision === "BLOCK") {
    return {
      tone: "blocked",
      text: `No limite com esta empresa para esta vaga: já tem ${c.used} em ${c.days} dias${comeBack(rotation.availableFrom)}`,
      disabled: true,
      canRelease: true,
    };
  }
  if (rotation.released && release) {
    return {
      tone: "released",
      text: `Liberado até ${formatDayMonth(release.validUntil)}. ${releasedLine(release)}`,
      disabled: false,
      canRelease: false,
    };
  }
  if (rotation.decision === "WARN" || level === "WARN") {
    return {
      tone: "warn",
      text: `Perto do limite: com esta vaga, ${c.withThis} de ${c.limit} em ${c.days} dias`,
      disabled: false,
      canRelease: false,
    };
  }
  return null;
}

/** "somando as lojas Bar do Zé Pinheiros, Bar do Zé Moema" (só quando a chave soma mais de uma loja). */
export function sumsStoresLine(group: EmployerGroup | null | undefined): string | null {
  if (!group || group.stores.length < 2) return null;
  return `somando as lojas ${group.stores.map((s) => s.name).join(", ")}`;
}

/** "Conta junto: ... (mesmo CNPJ raiz 12.345.678)" / "(mesma rede no Freela)" / "(só este cadastro: sem CNPJ)". */
export function employerSumsLine(group: EmployerGroup): string {
  const names = group.stores.map((s) => s.name).join(", ");
  if (group.kind === "CNPJ_ROOT") {
    return `Conta junto: ${names} (mesmo CNPJ raiz ${group.cnpjRoot ?? ""})`.replace(" )", ")");
  }
  if (group.kind === "NETWORK") return `Conta junto: ${names} (mesma rede no Freela)`;
  return `Conta junto: ${names} (só este cadastro: sem CNPJ)`;
}

export function employerTitle(group: EmployerGroup): string {
  const first = group.stores[0]?.name;
  return group.label ?? first ?? "Empresa";
}

/** "Coco Bambu (3 lojas, CNPJ raiz)" / "Bar do Zé (só este cadastro)". */
export function employerKindLine(group: EmployerGroup): string {
  const n = group.stores.length;
  if (group.kind === "CNPJ_ROOT") return `${employerTitle(group)} (${n} ${n === 1 ? "loja" : "lojas"}, CNPJ raiz)`;
  if (group.kind === "NETWORK") return `${employerTitle(group)} (${n} ${n === 1 ? "loja" : "lojas"}, mesma rede)`;
  return `${employerTitle(group)} (só este cadastro)`;
}

export const MODE_LABEL: Record<RotationMode, string> = {
  OFF: "desligado",
  SHADOW: "só contando, não tira ninguém de lista (teste)",
  ENFORCE: "valendo",
};

/** "Situação: desligado" etc. (só leitura, vem da chave). */
export function situationLine(mode: RotationMode): string {
  return `Situação: ${MODE_LABEL[mode]}`;
}

export function modeBanner(mode: RotationMode): string | null {
  if (mode === "OFF") return "Rodízio desligado. Nada é contado.";
  if (mode === "SHADOW") return "O rodízio está só contando. Ninguém sai de lista. A página mostra quem teria saído.";
  return null;
}

export const STATUS_LABEL: Record<RotationReportStatus, string> = {
  OVER: "Acima do limite",
  LIMIT: "No limite",
  WARN: "Perto",
};

/** O selo do par no relatório (sempre texto + ícone na tela). */
export function pairStatusLabel(item: Pick<ReportItem, "status" | "release">): string {
  if (item.status) {
    const label = STATUS_LABEL[item.status];
    return item.release && item.status !== "WARN" ? `${label} · liberado até ${formatDayMonth(item.release.validUntil)}` : label;
  }
  return item.release ? `Liberado até ${formatDayMonth(item.release.validUntil)}` : "";
}

/** "30 dias: 6 de 6 · 7 dias: 1 de 2" (a longa primeiro, como no desenho). */
export function pairCountsLine(item: Pick<ReportItem, "short" | "long">): string {
  return `${item.long.days} dias: ${item.long.peak} de ${item.long.limit} · ${item.short.days} dias: ${item.short.peak} de ${item.short.limit}`;
}

/** "Turnos: 14/11, 18/11 (feitos) · 28/11, 02/12 (confirmados)". */
export function shiftsLine(shifts: ReportItem["shifts"]): string {
  const done = shifts.filter((s) => s.state === "DONE").map((s) => formatDayMonth(s.day));
  const todo = shifts.filter((s) => s.state !== "DONE").map((s) => formatDayMonth(s.day));
  const parts: string[] = [];
  if (done.length) parts.push(`${done.join(", ")} (feitos)`);
  if (todo.length) parts.push(`${todo.join(", ")} (confirmados)`);
  return parts.length ? `Turnos: ${parts.join(" · ")}` : "Turnos: nenhum na janela";
}

/** "14 pares no limite · 23 perto" (resumo com conta). */
export function summaryHeadline(summary: { atLimit: number; warn: number }): string {
  return `${summary.atLimit} ${summary.atLimit === 1 ? "par" : "pares"} no limite · ${summary.warn} perto`;
}

/** A explicação da conta, para o resumo nunca vir sem a fonte (regra do dono). */
export function summaryExplanation(days: number, limit: number, warnAt: number | null): string {
  return `Par = freelancer + empresa. No limite: ${limit} turnos (feitos ou confirmados) em algum período de ${days} dias a partir de hoje.${warnAt ? ` Perto: ${warnAt}.` : " Nessa janela não há aviso: só o limite."}`;
}

export function summarySource(source: { from: string; to: string; readAt: string }): string {
  const at = new Date(source.readAt);
  const readAt = Number.isNaN(at.getTime())
    ? ""
    : `, lidas em ${new Intl.DateTimeFormat("pt-BR", {
        timeZone: SP_TZ,
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(at)}`;
  return `Fonte: candidaturas aceitas de ${formatDayMonth(source.from)} a ${formatDayMonth(source.to)}${readAt}.`;
}

const ENTRY_POINT_LABEL: Record<string, string> = {
  ROUND_ASK: "pré-seleção",
  ROUND_OPTIONS: "opções da empresa",
  CANDIDATE_LIST: "lista",
  GROUP_LIST: "lista do grupo",
  FEED: "mural",
  RESERVE_RANK: "suplente",
  RESERVE_DESIGNATE: "suplente escolhido",
  RESERVE_OFFER: "chamada de suplente",
  ACCEPT: "aceite",
  ACCEPT_ADMIN: "aceite pelo suporte",
  APPLY: "candidatura",
  SWAP: "troca",
};

/** "Teriam ficado de fora: 9 escolhas em 6 vagas (pré-seleção 5 · lista 3). Fonte: ..." */
export function shadowSummaryLine(
  mode: RotationMode,
  s: { events: number; pairs: number; vacancies: number; byEntryPoint: Record<string, number> },
  since: string | null,
): string {
  const verb = mode === "ENFORCE" ? "Ficaram de fora" : "Teriam ficado de fora";
  const parts = Object.entries(s.byEntryPoint)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${ENTRY_POINT_LABEL[k] ?? k.toLowerCase()} ${n}`);
  const where = parts.length ? ` (${parts.join(" · ")})` : "";
  const from = since ? ` desde ${formatDayMonth(since.slice(0, 10))}` : "";
  const source = mode === "ENFORCE" ? `eventos do rodízio${from}` : `eventos do modo teste${from}`;
  return `${verb}: ${s.events} ${s.events === 1 ? "escolha" : "escolhas"} em ${s.vacancies} ${s.vacancies === 1 ? "vaga" : "vagas"}${where}. Fonte: ${source}.`;
}

/** "Maria Souza · no limite (6 de 6 em 30 dias) · volta a partir de 12/12" (bloco "Ficaram de fora"). */
export function rotationOutLine(item: RotationOutItem): string {
  const base = `${item.name} · no limite (${item.used} de ${item.limit} em ${item.days} dias)`;
  return item.availableFrom ? `${base} · volta a partir de ${formatDayMonth(item.availableFrom)}` : base;
}

/** "Rodízio: 5 de 6 em 30 dias" (coluna da rodada). `null` sem os números da janela. */
export function rotationColumnLabel(rotation: AnyRotationView): string | null {
  const c = windowCount(rotation);
  return c ? `Rodízio: ${c.withThis} de ${c.limit} em ${c.days} dias` : null;
}

/** O corpo `details` do 422 `ROTATION_LIMIT_REACHED` do "Colocar na vaga" (ou `null`). */
export function rotationLimitOf(error: unknown): { message: string | null; details: RotationLimitDetails } | null {
  const e = apiErrorOf(error);
  if (e.status !== 422 || e.code !== "ROTATION_LIMIT_REACHED") return null;
  const details = e.extra.details;
  if (!details || typeof details !== "object") return null;
  return { message: e.message, details: details as RotationLimitDetails };
}

/** Os limites que passam a valer com a exceção (o super-admin vê o tamanho dela). */
export function releaseEffectLine(
  summary: RotationSummary | null | undefined,
  extra: number,
  validUntil: string,
): string | null {
  const p = summary?.params;
  if (!p) return null;
  return `Com ${extra} a mais: até ${p.shortLimit + extra} em ${p.shortDays} dias e ${p.longLimit + extra} em ${p.longDays} dias, até ${formatDayMonth(validUntil)}.`;
}

/** Ordena as linhas desligadas por último sem mexer na ordem das demais. */
export function stableDisabledLast<T>(items: T[], disabledOf: (item: T) => boolean): T[] {
  return [...items.filter((i) => !disabledOf(i)), ...items.filter(disabledOf)];
}

/** A linha do freelancer em `freelancers/page.tsx`: "Limite de turnos: no limite com 1 empresa · perto com 1". */
export function freelancerLimitLine(items: Pick<ReportItem, "status">[]): string | null {
  const atLimit = items.filter((i) => i.status === "LIMIT" || i.status === "OVER").length;
  const near = items.filter((i) => i.status === "WARN").length;
  if (atLimit === 0 && near === 0) return null;
  const empresas = (n: number) => `${n} ${n === 1 ? "empresa" : "empresas"}`;
  return `Limite de turnos: no limite com ${empresas(atLimit)} · perto com ${empresas(near)}`;
}

type LimitItem = Pick<ReportItem, "status"> & { providerGlobalId?: string; employerGroup?: { key: string } };

const STATUS_RANK: Record<string, number> = { OVER: 3, LIMIT: 2, WARN: 1 };

/**
 * Junta o relatório da janela longa e o da curta (a API calcula o `status` só pela janela pedida):
 * cada par (pessoa + empresa) fica com a pior situação das duas. Sem a chave do par, os itens
 * de cada janela são tratados como pares distintos.
 */
export function mergeWindowItems(long: LimitItem[], short: LimitItem[]): LimitItem[] {
  const keyOf = (i: LimitItem, n: number, w: string) =>
    i.employerGroup ? `${i.providerGlobalId ?? ""}|${i.employerGroup.key}` : `${w}${n}`;
  const out = new Map<string, LimitItem>();
  const add = (items: LimitItem[], w: string) =>
    items.forEach((item, n) => {
      const key = keyOf(item, n, w);
      const prev = out.get(key);
      if (!prev || (STATUS_RANK[item.status ?? ""] ?? 0) > (STATUS_RANK[prev.status ?? ""] ?? 0)) out.set(key, item);
    });
  add(long, "L");
  add(short, "S");
  return [...out.values()];
}

/** A janela do relatório a abrir ("Ver no rodízio"): a que tem mais gente no limite, depois mais gente perto; empate fica na longa. */
export function worstWindowOf(long: Pick<ReportItem, "status">[], short: Pick<ReportItem, "status">[]): RotationWindowKind {
  const count = (items: Pick<ReportItem, "status">[]) => ({
    atLimit: items.filter((i) => i.status === "LIMIT" || i.status === "OVER").length,
    near: items.filter((i) => i.status === "WARN").length,
  });
  const l = count(long);
  const s = count(short);
  if (s.atLimit !== l.atLimit) return s.atLimit > l.atLimit ? "SHORT" : "LONG";
  return s.near > l.near ? "SHORT" : "LONG";
}

/** O alvo do diálogo "Liberar com motivo" a partir da linha da lista (`provider.providerGlobalId` + `rotation`). */
export function releaseTargetOfRow(row: {
  providerName?: string | null;
  providerGlobalId?: string | null;
  rotation?: AnyRotationView | null;
}): {
  providerGlobalId: string;
  contractorId: string;
  providerName: string;
  employerLabel: string;
  storeNames: string[];
  todayLine: string;
} | null {
  const r = row.rotation;
  const group = employerGroupOf(r);
  const contractorId = group?.stores?.[0]?.contractorId;
  if (!r || !group || !contractorId || !row.providerGlobalId) return null;
  const c = windowCount(r);
  if (!c) return null;
  return {
    providerGlobalId: row.providerGlobalId,
    contractorId,
    providerName: row.providerName ?? "Freelancer",
    employerLabel: employerTitle(group),
    storeNames: group.stores.map((s) => s.name),
    todayLine: `Hoje: ${c.used} de ${c.limit} em ${c.days} dias${r.decision === "BLOCK" ? " (no limite)" : ""}`,
  };
}

/** O alvo do diálogo a partir do 422 do "Colocar na vaga" (`details.release` manda a pessoa, a loja e a data). */
export function releaseTargetOf422(
  details: RotationLimitDetails,
  providerName: string,
  group?: EmployerGroup | null,
): {
  target: {
    providerGlobalId: string;
    contractorId: string;
    providerName: string;
    employerLabel: string;
    storeNames: string[];
    todayLine: string;
  };
  initialValidUntil: string;
} | null {
  const release = details.release;
  if (!release) return null;
  return {
    target: {
      providerGlobalId: release.providerGlobalId,
      contractorId: release.contractorId,
      providerName,
      employerLabel: group ? employerTitle(group) : "esta empresa",
      storeNames: group?.stores.map((s) => s.name) ?? [],
      todayLine: `Hoje: ${details.used} de ${details.limit} em ${details.days} dias (no limite)`,
    },
    initialValidUntil: release.suggestedValidUntil,
  };
}
