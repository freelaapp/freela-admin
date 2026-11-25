import { formatCents } from "@/lib/money";
import type {
  HiringRecord,
  LegalHold,
  PrintedRecord,
  RecordActor,
  RecordExportRow,
  RecordItem,
  RecordRpa,
  RecordSection,
} from "@/modules/admin/infrastructure/hiring-record-api";

/**
 * Textos da ficha da contratação (risco trabalhista F4, 6.3; A4; `ux-f3-f4.md` §5.3–§5.5). Funções
 * puras. Horas em Brasília; dias civis (`AAAA-MM-DD`, a guarda) nunca passam por fuso.
 */

const SP_TZ = "America/Sao_Paulo";

/** As 12 seções, NA ORDEM. A seção nunca some: a ausência também precisa ficar provada. */
export const RECORD_SECTION_ORDER = [
  { key: "OFFER", number: 1, title: "Oferta" },
  { key: "APPLICATIONS", number: 2, title: "Candidaturas" },
  { key: "PRESELECTION", number: 3, title: "Pré-seleção e ordem" },
  { key: "INVITATIONS", number: 4, title: "Convites e respostas" },
  { key: "CHOICE", number: 5, title: "Escolha e trocas" },
  { key: "CONTRACT", number: 6, title: "Contrato e aceites" },
  { key: "ATTENDANCE", number: 7, title: "Presença" },
  { key: "PAYMENT", number: 8, title: "Pagamento, recibo e seguro" },
  { key: "REVIEWS", number: 9, title: "Avaliações" },
  { key: "MESSAGES", number: 10, title: "Mensagens" },
  { key: "OCCURRENCES", number: 11, title: "Ocorrências e suporte" },
  { key: "TERMS_ROTATION", number: 12, title: "Termos e limite" },
] as const;

export const RECORD_EMPTY_TEXT = "Nada registrado.";
export const RECORD_ERROR_TEXT = "Não foi possível montar a ficha.";
export const RECORD_DISABLED_TEXT = "A ficha da contratação ainda não está ligada.";
export const RECORD_FORBIDDEN_TEXT = 'Seu usuário não tem acesso à área "Registros de prova".';
export const RECORD_NOT_FOUND_TEXT = "Vaga não encontrada.";

const ACTOR_KIND_LABEL: Record<string, string> = {
  CONTRACTOR: "empresa",
  PROVIDER: "freelancer",
  ADMIN: "suporte",
  SYSTEM: "sistema",
};

const CHANNEL_LABEL: Record<string, string> = {
  WHATSAPP: "WhatsApp",
  PAGE: "página do link",
  SITE: "site",
  APP: "app",
  PUSH: "push",
  ADMIN: "suporte",
  SYSTEM: "sistema",
  OTHER: "outro",
  EMAIL: "e-mail",
};

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

interface BrParts {
  y: string;
  m: string;
  d: string;
  hh: string;
  mm: string;
  weekday: number;
}

function brParts(iso: string | null | undefined): BrParts | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: SP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const y = get("year");
  const m = get("month");
  const d = get("day");
  return { y, m, d, hh: get("hour"), mm: get("minute"), weekday: new Date(`${y}-${m}-${d}T12:00:00.000Z`).getUTCDay() };
}

function hourShort(p: BrParts): string {
  return p.mm === "00" ? `${Number(p.hh)}h` : `${Number(p.hh)}h${p.mm}`;
}

/** "22/11 10h02" (Brasília). */
export function itemWhen(iso: string): string {
  const p = brParts(iso);
  return p ? `${p.d}/${p.m} ${p.hh}h${p.mm}` : "—";
}

/** "24/11/2026 14h05" (Brasília). */
export function fullWhen(iso: string): string {
  const p = brParts(iso);
  return p ? `${p.d}/${p.m}/${p.y} ${p.hh}h${p.mm}` : "—";
}

/** "29/11/2031" de um dia civil AAAA-MM-DD (sem fuso). */
export function civilDay(day: string | null | undefined): string {
  const m = day ? /^(\d{4})-(\d{2})-(\d{2})/.exec(day) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
}

/** "12.345.678/0001-90" (só com 14 dígitos; senão devolve como veio). */
export function formatCnpj(cnpj: string | null | undefined): string | null {
  if (!cnpj) return null;
  const digits = cnpj.replace(/\D/g, "");
  if (digits.length !== 14) return cnpj;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

/**
 * As 12 seções na ordem do §5.2, cada uma presente (a que a API não mandou entra vazia). Uma seção a
 * mais, de uma API mais nova, vai depois das 12, sem quebrar.
 */
export function orderedSections(sections: RecordSection[]): RecordSection[] {
  const byKey = new Map(sections.map((s) => [s.key, s]));
  const known: RecordSection[] = RECORD_SECTION_ORDER.map((def) => {
    const got = byKey.get(def.key);
    return {
      key: def.key,
      number: def.number,
      title: got?.title || def.title,
      empty: got ? got.empty || got.items.length === 0 : true,
      items: got?.items ?? [],
      note: got?.note ?? null,
    };
  });
  const knownKeys = new Set<string>(RECORD_SECTION_ORDER.map((s) => s.key));
  const extra = sections.filter((s) => !knownKeys.has(s.key));
  return [...known, ...extra];
}

/** "4 Convites e respostas (14)". */
export function sectionHeading(section: RecordSection): string {
  const count = section.items.length > 0 ? ` (${section.items.length})` : "";
  return `${section.number ?? ""} ${section.title ?? section.key}${count}`.trim();
}

/** "Carla Mendes (empresa)", "Ana Lima (suporte)", "Sistema". */
export function actorLabel(actor: RecordActor): string {
  const kind = ACTOR_KIND_LABEL[actor.kind] ?? actor.kind.toLowerCase();
  if (actor.kind === "SYSTEM") return "Sistema";
  return actor.name ? `${actor.name} (${kind})` : `Sem nome (${kind})`;
}

export function channelLabel(channel: string | null | undefined): string | null {
  if (!channel) return null;
  return CHANNEL_LABEL[channel] ?? channel.toLowerCase();
}

/** "22/11 10h02 · Carla Mendes (empresa) · site · IP 200.1.2.3". */
export function itemMeta(item: RecordItem): string {
  const parts = [itemWhen(item.at), actorLabel(item.actor)];
  const ch = channelLabel(item.channel);
  if (ch) parts.push(ch);
  if (item.ip) parts.push(`IP ${item.ip}`);
  return parts.join(" · ");
}

/** "Bar do Zé (CNPJ 12.345.678/0001-90) · Garçom". */
export function recordCompanyLine(record: HiringRecord): string {
  const c = record.vacancy.contractor;
  const cnpj = formatCnpj(c.cnpj);
  const company = `${c.name ?? "Empresa sem nome"}${cnpj ? ` (CNPJ ${cnpj})` : ""}`;
  return `${company} · ${record.vacancy.title ?? "Vaga sem título"}`;
}

/** "sáb 29/11/2026, 18h–23h · R$ 120,00". */
export function recordShiftLine(record: HiringRecord): string {
  const start = brParts(record.vacancy.startTime);
  const end = brParts(record.vacancy.endTime);
  const parts: string[] = [];
  if (start) {
    const day = `${WEEKDAYS[start.weekday]} ${start.d}/${start.m}/${start.y}`;
    parts.push(end ? `${day}, ${hourShort(start)}–${hourShort(end)}` : `${day}, ${hourShort(start)}`);
  }
  if (record.vacancy.valueInCents !== null && record.vacancy.valueInCents !== undefined) {
    parts.push(formatCents(record.vacancy.valueInCents));
  }
  return parts.join(" · ") || "—";
}

/** O cabeçalho impresso: "Ficha da contratação · gerada em 24/11/2026 14h05 por Ana Lima". */
export function printedHeader(printed: Pick<PrintedRecord, "generatedAt" | "generatedByName">): string {
  return `Ficha da contratação · gerada em ${fullWhen(printed.generatedAt)} por ${printed.generatedByName}`;
}

const LEGAL_HOLD_KIND_LABEL: Record<string, string> = {
  LAWSUIT: "Ação trabalhista",
  INSPECTION: "Fiscalização",
  OTHER: "Outro",
};

export function legalHoldKindLabel(kind: string): string {
  return LEGAL_HOLD_KIND_LABEL[kind] ?? kind;
}

/** "Guardada por processo: 0001234-56.2027.5.15.0001 · desde 10/03/2027 · por Ana Lima". */
export function legalHoldBadge(hold: Pick<LegalHold, "reference" | "createdAt" | "createdByName">): string {
  const p = brParts(hold.createdAt);
  const since = p ? `${p.d}/${p.m}/${p.y}` : "—";
  return `Guardada por processo: ${hold.reference} · desde ${since} · por ${hold.createdByName}`;
}

const EXPORT_FORMAT_LABEL: Record<string, string> = {
  VIEW: "Abriu a ficha",
  PRINT: "Imprimiu (PDF)",
  CSV: "Baixou o CSV",
};

/** "Imprimiu (PDF) · Ana Lima · 24/11/2026 14h05". */
export function exportLine(row: RecordExportRow): string {
  return `${EXPORT_FORMAT_LABEL[row.format] ?? row.format} · ${row.adminName} · ${fullWhen(row.createdAt)}`;
}

/**
 * A conta do RPA (Q13: a impressão leva "contrato, recibo, cálculo das retenções e seguro"). Cada linha
 * com o valor; a última é a conta do líquido (regra do dono: todo número com a conta).
 */
export function rpaLines(rpa: RecordRpa): Array<{ label: string; value: string }> {
  const lines = [
    { label: "Valor bruto (base)", value: formatCents(rpa.grossInCents) },
    { label: "INSS retido", value: `− ${formatCents(rpa.inssInCents)}` },
    { label: "IR retido", value: `− ${formatCents(rpa.irInCents)}` },
    { label: "ISS retido", value: `− ${formatCents(rpa.issInCents)}` },
    { label: "Líquido pago ao freelancer", value: formatCents(rpa.netInCents) },
  ];
  if (rpa.inssProvisionInCents > 0) {
    lines.push({
      label: "INSS da empresa (provisão, não sai do líquido)",
      value: formatCents(rpa.inssProvisionInCents),
    });
  }
  return lines;
}

export function rpaCalc(rpa: RecordRpa): string {
  return `Conta: ${formatCents(rpa.grossInCents)} − ${formatCents(rpa.inssInCents)} (INSS) − ${formatCents(rpa.irInCents)} (IR) − ${formatCents(rpa.issInCents)} (ISS) = ${formatCents(rpa.netInCents)}. Fonte: documento fiscal da vaga${rpa.number ? ` nº ${rpa.number}` : ""}.`;
}

/**
 * O corpo do contrato para a impressão: o `contractHtml` é um documento inteiro (com `<head>` e
 * `<style>`). Só o `<body>` entra na página, sem `<script>`, `<style>`, `<link>`, `<iframe>`,
 * `<object>`, `<embed>`, atributos `on*` nem links `javascript:` (o estilo do contrato vazaria para o
 * painel). Fora do navegador (sem `DOMParser`), `null`.
 */
export function contractBodyForPrint(html: string | null | undefined): string | null {
  if (!html) return null;
  if (typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, link, meta, iframe, object, embed, base").forEach((el) => el.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      else if ((name === "href" || name === "src") && value.startsWith("javascript:")) {
        el.removeAttribute(attr.name);
      }
    }
  });
  const body = doc.body?.innerHTML?.trim();
  return body ? body : null;
}

/** "Seguro: apólice X · de 29/11/2026 18h00 a 29/11/2026 23h00 · emitido". */
export function insuranceLine(insurance: HiringRecord["attachments"]["insurance"]): string | null {
  if (!insurance) return null;
  const parts = [`Apólice ${insurance.policy ?? "—"}`];
  if (insurance.coveredFrom || insurance.coveredTo) {
    parts.push(
      `cobertura de ${insurance.coveredFrom ? fullWhen(insurance.coveredFrom) : "—"} a ${insurance.coveredTo ? fullWhen(insurance.coveredTo) : "—"}`,
    );
  }
  if (insurance.status) parts.push(`situação: ${insurance.status.toLowerCase()}`);
  return parts.join(" · ");
}

/** Os dados de cada item, para a tabela de "detalhes" (a API já manda só os campos permitidos). */
export function itemDataPairs(item: RecordItem): Array<{ key: string; value: string }> {
  return Object.entries(item.data ?? {})
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([key, v]) => ({
      key,
      value: typeof v === "object" ? JSON.stringify(v) : String(v),
    }));
}
