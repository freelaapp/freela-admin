import type { ClientRanking, ClientReportPeriodId, RankingRow } from "../infrastructure/client-report-api";
import type { GeneralReport } from "./general-reports";
import { periodText, reportMoney, reportPct } from "./client-report-presentation";

/** Ordem, textos e PDF do ranking de clientes. Puro, sem React. */

export type RankingOrder = "efficiency" | "completed" | "open" | "paid" | "fee" | "noShows" | "cancelled";

export const RANKING_ORDERS: Array<{ id: RankingOrder; label: string }> = [
  { id: "efficiency", label: "Eficiência" },
  { id: "completed", label: "Vagas concluídas" },
  { id: "open", label: "Vagas abertas" },
  { id: "paid", label: "Pago aos freelancers" },
  { id: "fee", label: "Taxa do Freela" },
  { id: "noShows", label: "Faltas" },
  { id: "cancelled", label: "Canceladas pelo cliente" },
];

export const rankingOrderLabel = (order: RankingOrder): string => RANKING_ORDERS.find((o) => o.id === order)?.label ?? "";

const VALUE: Record<Exclude<RankingOrder, "efficiency">, (r: RankingRow) => number> = {
  completed: (r) => r.completed,
  open: (r) => r.open,
  paid: (r) => r.freelancerCents,
  fee: (r) => r.feeCents,
  noShows: (r) => r.noShows,
  cancelled: (r) => r.cancelledByClient,
};

export interface RankedRow {
  row: RankingRow;
  /** `null` = sem posição (poucas vagas abertas na ordem por eficiência). */
  position: number | null;
}

const byCompletedThenName = (a: RankingRow, b: RankingRow) => b.completed - a.completed || a.name.localeCompare(b.name, "pt-BR");

/**
 * Na eficiência, quem tem menos de `minVacancies` vagas abertas (ou não tem a conta) vai para o fim, sem posição:
 * com poucas vagas um 100% não diz nada. Empate: mais vagas concluídas, depois nome. As outras ordens são do maior
 * para o menor, com o mesmo desempate.
 */
export function rankClients(rows: RankingRow[], order: RankingOrder, minVacancies: number): RankedRow[] {
  if (order !== "efficiency") {
    const value = VALUE[order];
    return [...rows].sort((a, b) => value(b) - value(a) || byCompletedThenName(a, b)).map((row, i) => ({ row, position: i + 1 }));
  }
  const counts = (r: RankingRow) => r.open >= minVacancies && r.efficiencyPct !== null;
  const ranked = rows.filter(counts).sort((a, b) => (b.efficiencyPct ?? 0) - (a.efficiencyPct ?? 0) || byCompletedThenName(a, b));
  const rest = rows.filter((r) => !counts(r)).sort(byCompletedThenName);
  return [...ranked.map((row, i) => ({ row, position: i + 1 })), ...rest.map((row) => ({ row, position: null }))];
}

/** Aviso de quem ficou sem posição; `null` = ninguém. */
export function unrankedNote(count: number, minVacancies: number): string | null {
  if (count === 0) return null;
  const who = count === 1 ? "1 cliente fica" : `${count} clientes ficam`;
  return `${who} no fim, sem posição, por ter menos de ${minVacancies} vagas abertas no período. Com poucas vagas a eficiência engana.`;
}

export const placeText = (r: Pick<RankingRow, "city" | "uf">): string => [r.city, r.uf].filter(Boolean).join("/") || "Cidade não informada";

export const efficiencyText = (pct: number | null): string => (pct === null ? "–" : reportPct(pct));

export const noShowsText = (r: Pick<RankingRow, "noShows" | "noShowPct">): string =>
  r.noShowPct === null ? String(r.noShows) : `${r.noShows} (${reportPct(r.noShowPct)})`;

/** Mensagem do período personalizado que ainda não dá para pedir; `null` = pode carregar. */
export function periodMissing(period: ClientReportPeriodId, from: string, to: string): string | null {
  if (period !== "custom") return null;
  if (!from || !to) return "Preencha a data inicial e a final para ver o ranking.";
  if (from > to) return "A data final precisa ser igual ou depois da inicial.";
  return null;
}

export interface RankingExplanation {
  title: string;
  what: string;
  source: string;
}

/** A conta e a fonte de cada número, em texto curto. */
export function rankingExplanations(minVacancies: number): RankingExplanation[] {
  return [
    { title: "Vagas abertas", what: "Vagas do cliente com turno no período e que já começaram. Ficam de fora as de teste e as apagadas pelo cliente sem ter escolhido ninguém.", source: "Data do turno de cada vaga, no horário de Brasília." },
    { title: "Vagas concluídas", what: "Vagas em que o serviço aconteceu e foi encerrado.", source: "Situação do serviço gravada na vaga." },
    {
      title: "Eficiência",
      what: `Concluídas ÷ abertas × 100. Com menos de ${minVacancies} vagas abertas, o cliente fica no fim da lista, sem posição.`,
      source: "Os dois números acima.",
    },
    { title: "Faltas", what: "Vagas em que o freelancer confirmado não foi e o serviço não aconteceu. A porcentagem é faltas ÷ abertas.", source: "Faltas registradas na vaga." },
    { title: "Canceladas pelo cliente", what: "Vagas que o próprio cliente cancelou. A cancelada sem nenhum candidato conta como vaga sem freelancer, não aqui.", source: "Cancelamentos registrados na vaga." },
    { title: "Pago aos freelancers", what: "O que é pago aos freelancers nas vagas concluídas, sem taxas.", source: "Valor gravado em cada vaga na contratação." },
    { title: "Taxa do Freela", what: "Só a taxa de serviço das vagas concluídas, já com o desconto do plano.", source: "Taxa gravada em cada vaga." },
  ];
}

export const RANKING_SCOPE_TEXT =
  "São as mesmas contas do relatório do cliente e do painel. Só vale para o Freela Empresa (Bares e Restaurantes) e inclui os clientes Premium.";

export const rankingFileName = (from: string, to: string): string => `Ranking-de-clientes-${from}-a-${to}.pdf`;

const plain = (cents: number) => reportMoney(cents).replace("R$ ", "");

/** O mesmo ranking como relatório geral, para o PDF (`buildGeneralReportPdf`). Dinheiro sem "R$": o cabeçalho diz. */
export function buildRankingReport(data: ClientRanking, order: RankingOrder): GeneralReport {
  const t = data.totals;
  const [open, completed, efficiency, noShows, cancelled, paid, fee] = rankingExplanations(data.minVacancies);
  const note = (e: RankingExplanation) => `${e.what} Fonte: ${e.source}`;
  const ranked = rankClients(data.rows, order, data.minVacancies);
  return {
    heading: `Ranking de clientes · ${periodText(data.period.from, data.period.to)} · ordem: ${rankingOrderLabel(order)}`,
    cards: [
      { label: "Clientes com vaga no período", value: String(t.clients), note: `Clientes com pelo menos uma vaga que já começou no período. ${RANKING_SCOPE_TEXT}` },
      { label: "Vagas abertas", value: String(t.open), note: note(open) },
      { label: "Vagas concluídas", value: String(t.completed), note: note(completed) },
      { label: "Eficiência", value: efficiencyText(t.efficiencyPct), note: note(efficiency) },
      { label: "Faltas", value: String(t.noShows), note: note(noShows) },
      { label: "Canceladas pelo cliente", value: String(t.cancelledByClient), note: note(cancelled) },
      { label: "Pago aos freelancers", value: reportMoney(t.freelancerCents), note: note(paid) },
      { label: "Taxa do Freela", value: reportMoney(t.feeCents), note: note(fee) },
    ],
    table: {
      head: ["#", "Cliente", "Cidade", "Abertas", "Concl.", "Efic.", "Faltas", "Cancel.", "Pago (R$)", "Taxa (R$)"],
      widths: [8, 48, 22, 15, 12, 13, 11, 14, 19, 20],
      right: [true, false, false, true, true, true, true, true, true, true],
      rows: ranked.map(({ row: r, position }) => [
        position === null ? "-" : String(position),
        r.name,
        placeText(r),
        String(r.open),
        String(r.completed),
        efficiencyText(r.efficiencyPct),
        String(r.noShows),
        String(r.cancelledByClient),
        plain(r.freelancerCents),
        plain(r.feeCents),
      ]),
    },
  };
}
