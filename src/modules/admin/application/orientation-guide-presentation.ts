import type {
  OrientationEventRow,
  OrientationProviderDetail,
  OrientationProviderGuide,
} from "@/modules/admin/infrastructure/orientation-api";

/**
 * Detalhe do freelancer na orientação de uso (risco trabalhista F4, 5; A11; `ux-f3-f4.md` §7.9).
 * Funções puras, só com o bloco `guide` da API (chave `ORIENTATION_USAGE_GUIDE_ENABLED`). Horas em
 * Brasília. Vocabulário sem "aula", "aprovado" nem "reprovado" (Q27): o registro antigo de reprovação
 * aparece como "não liberado".
 */

const SP_TZ = "America/Sao_Paulo";

/** A baixa prioridade de quem veio do script dos antigos reprovados sai sozinha em 90 dias (Q24, P7). */
export const LEGACY_LOW_PRIORITY_DAYS = 90;

export const LIBERAR_SEM_ORIENTACAO = "Liberar sem orientação";
export const LIBERAR_SEM_ORIENTACAO_TEXT =
  "A pessoa passa a ver vagas sem a orientação. Fica registrado quem liberou e o motivo.";

function parts(iso: string | null | undefined) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const p = new Intl.DateTimeFormat("pt-BR", {
    timeZone: SP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return { y: get("year"), m: get("month"), d: get("day"), hh: get("hour"), mm: get("minute") };
}

/** "24/11 14h05". */
export function dayHour(iso: string | null | undefined): string {
  const p = parts(iso);
  return p ? `${p.d}/${p.m} ${p.hh}h${p.mm}` : "—";
}

/** "12/11". */
export function dayMonth(iso: string | null | undefined): string {
  const p = parts(iso);
  return p ? `${p.d}/${p.m}` : "—";
}

/** "12/11/2026". */
export function fullDay(iso: string | null | undefined): string {
  const p = parts(iso);
  return p ? `${p.d}/${p.m}/${p.y}` : "—";
}

/** "2026-12-01" → "01/12/2026". */
export function versionLabel(code: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(code);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : code;
}

/** O último "Participou" ao vivo (inscrição com resultado APPROVED). */
function lastLiveAttendedAt(d: OrientationProviderDetail): string | null {
  const done = d.enrollments
    .filter((e) => e.status === "APPROVED")
    .map((e) => e.resultAt ?? e.session.startsAt)
    .sort();
  return done.length ? done[done.length - 1] : null;
}

/** A liberação manual (o `status_changed` com `via: MANUAL`), para "por {nome}: "{motivo}"". */
function manualRelease(events: OrientationEventRow[]): { at: string; by: string | null; reason: string | null } | null {
  const hits = events
    .filter((e) => {
      const det = (e.detail ?? {}) as { to?: string; via?: string };
      return e.action === "status_changed" && det.to === "APPROVED" && det.via === "MANUAL";
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const e = hits[0];
  if (!e) return null;
  const reason = ((e.detail ?? {}) as { reason?: unknown }).reason;
  return { at: e.createdAt, by: e.actorName ?? null, reason: typeof reason === "string" ? reason : null };
}

/**
 * "Participou, falta confirmar as regras": participou do encontro ao vivo (há "Participou" na
 * chamada) e ainda está pendente, sem o aceite da versão em vigor (Q23). A API não manda esse estado
 * pronto no Admin: é derivado aqui. CONFERIR COM A E6 (`waitingLiveMark` é o inverso, do lado do app).
 */
export function waitingRulesAcceptance(d: OrientationProviderDetail): boolean {
  const g = d.guide;
  if (!g || d.status !== "PENDING") return false;
  const accepted = g.rulesAcceptance?.currentVersion === true;
  return !accepted && lastLiveAttendedAt(d) !== null;
}

/**
 * A situação do §7.9, uma destas:
 * - "Pendente";
 * - "Viu o vídeo em 24/11 14h05 · regras aceitas (versão 01/12/2026)";
 * - "Participou ao vivo em 12/11 · regras aceitas em 12/11";
 * - "Liberado pelo suporte em 12/11/2026 por Ana Lima: "motivo"";
 * - "Participou (registro antigo: não liberado em 12/10/2026) · baixa prioridade".
 * Sem `guide` (chave desligada): `null`, e a tela fica a de hoje.
 */
export function guideSituation(d: OrientationProviderDetail): string | null {
  const g = d.guide;
  if (!g) return null;
  if (g.legacyRejected) {
    const when = g.legacyRejected.rejectedAt ? ` em ${fullDay(g.legacyRejected.rejectedAt)}` : "";
    return `Participou (registro antigo: não liberado${when})${g.lowPriority.active ? " · baixa prioridade" : ""}`;
  }
  if (d.status === "PENDING") {
    return waitingRulesAcceptance(d) ? "Participou, falta confirmar as regras" : "Pendente";
  }
  // Não liberado (registro antigo que o script ainda não converteu): o selo já diz; sem frase a mais.
  if (d.status !== "APPROVED") return null;
  const rules = g.rulesAcceptance;
  switch (g.doneVia) {
    case "VIDEO": {
      const at = g.videoProgress?.completedAt ?? d.statusAt;
      const accepted = rules ? ` · regras aceitas (versão ${versionLabel(rules.versionCode)})` : "";
      return `Viu o vídeo em ${dayHour(at)}${accepted}`;
    }
    case "LIVE": {
      const at = lastLiveAttendedAt(d) ?? d.statusAt;
      const accepted = rules ? ` · regras aceitas em ${dayMonth(rules.acceptedAt)}` : "";
      return `Participou ao vivo em ${dayMonth(at)}${accepted}`;
    }
    case "SUPPORT": {
      const m = manualRelease(d.events);
      const at = m?.at ?? d.statusAt;
      const by = m?.by ? ` por ${m.by}` : "";
      const reason = m?.reason ? `: "${m.reason}"` : "";
      return `Liberado pelo suporte em ${fullDay(at)}${by}${reason}`;
    }
    case "HISTORY":
      return "Liberado pelo histórico de serviços (já trabalhava antes da orientação)";
    default:
      return "Liberado";
  }
}

/**
 * "Baixa prioridade: sim · desde 01/12 · motivo: orientação antiga (não liberado em 12/10) · sai em
 * 01/03" (a saída em 90 dias só para quem veio do script dos antigos reprovados; Q24).
 */
export function lowPriorityLine(guide: OrientationProviderGuide): string | null {
  if (!guide.lowPriority.active) return null;
  const since = guide.lowPriority.since;
  const parts = ["Baixa prioridade: sim"];
  if (since) parts.push(`desde ${dayMonth(since)}`);
  if (guide.legacyRejected) {
    const when = guide.legacyRejected.rejectedAt ? ` em ${dayMonth(guide.legacyRejected.rejectedAt)}` : "";
    parts.push(`motivo: orientação antiga (não liberado${when})`);
    if (since) {
      const out = new Date(new Date(since).getTime() + LEGACY_LOW_PRIORITY_DAYS * 86_400_000).toISOString();
      parts.push(`sai em ${dayMonth(out)}`);
    }
  }
  return parts.join(" · ");
}

/** "Corrigir presença" só para quem veio do encontro ao vivo: para quem veio do vídeo, a presença não decide nada (T31). */
export function canCorrectAttendance(d: OrientationProviderDetail): boolean {
  if (d.status !== "APPROVED") return false;
  if (!d.guide) return true;
  return d.guide.doneVia === "LIVE";
}
