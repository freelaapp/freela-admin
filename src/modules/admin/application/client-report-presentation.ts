import type {
  ClientReport,
  ClientReportPeriodId,
  ReportChange,
  ReportClient,
} from "../infrastructure/client-report-api";
import { normalizeText } from "./search-text";

/** Textos e formatos do relatório do cliente. Puro, sem React. */

/** "R$ 4.680,00": o documento usa o ponto de milhar (pedido, item 1). */
export function reportMoney(cents: number): string {
  const [int, dec] = (Math.abs(cents) / 100).toFixed(2).split(".");
  return `${cents < 0 ? "-" : ""}R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${dec}`;
}

const decimal = (value: number): string =>
  (Number.isInteger(value) ? String(value) : value.toFixed(1)).replace(".", ",");

/** "85,7%" e "80%". */
export const reportPct = (value: number): string => `${decimal(value)}%`;

/** "2026-12-01" → "01/12/2026". */
export const reportDay = (iso: string): string => iso.split("-").reverse().join("/");

export function periodText(from: string, to: string): string {
  return from === to ? reportDay(from) : `${reportDay(from)} a ${reportDay(to)}`;
}

const signed = (value: number, text: string): string => (value > 0 ? `+${text}` : text);

/** Só a variação: "+12%", "-3", "+R$ 130,00", "+2,3 pontos". `null` sem base ou sem mudança. */
export function changeValue(change: ReportChange): string | null {
  if (change.kind === "NONE" || change.value === 0) return null;
  switch (change.kind) {
    case "PERCENT":
      return signed(change.value, reportPct(change.value));
    case "MONEY":
      return signed(change.value, reportMoney(change.value));
    case "COUNT":
      return signed(change.value, String(change.value));
    case "POINTS":
      return signed(change.value, `${decimal(change.value)} ${Math.abs(change.value) === 1 ? "ponto" : "pontos"}`);
  }
}

/** A linha de baixo do cartão. */
export function changeLine(change: ReportChange): string {
  if (change.kind === "NONE") return "Sem base de comparação";
  const value = changeValue(change);
  if (!value) return "Igual ao período anterior";
  // Em reais a frase inteira não cabe na largura do cartão.
  return `${value} sobre o ${change.kind === "MONEY" ? "" : "período "}anterior`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "4 faltas de freelancer e 2 cancelamentos feitos pelo cliente." */
export function notCompletedText(report: Pick<ClientReport, "notCompleted">): {
  title: string;
  detail: string;
} | null {
  const { count, parts } = report.notCompleted;
  if (count === 0) return null;
  const texts = parts.map((p) => p.text);
  const last = texts.pop() ?? "";
  return {
    title: `${plural(count, "vaga não concluída", "vagas não concluídas")}:`,
    detail: `${texts.length ? `${texts.join(", ")} e ${last}` : last}.`,
  };
}

export const ratingCountText = (count: number): string =>
  count === 0 ? "sem avaliações no período" : `de 5,0 · ${plural(count, "avaliação", "avaliações")}`;
export const ratingText = (average: number | null): string =>
  average === null ? "–" : average.toFixed(1).replace(".", ",");
export const weeksText = (weeks: number): string => plural(weeks, "semana", "semanas");
export const overtimeText = (times: number | null): string =>
  times === null ? "sem dado" : plural(times, "vez", "vezes");
export const STATUS_TEXT = { HABITUAL: "Habitual", ATTENTION: "Atenção" } as const;

/** O PDF não tem reticências automáticas: o texto longo é cortado aqui. */
export function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** "Relatorio-Padaria-do-Joao-2026-12-01-a-2026-12-15.pdf": sem acento nem caractere especial. */
export function reportFileName(clientName: string, from: string, to: string): string {
  const name = clientName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `Relatorio-${name || "Cliente"}-${from}-a-${to}.pdf`;
}

/** "Campinas/SP · Grátis": separa clientes com o mesmo nome na busca. */
export function clientDetail(client: Pick<ReportClient, "city" | "uf" | "planName">): string {
  const place = [client.city, client.uf].filter(Boolean).join("/");
  return [place || "Cidade não informada", `plano ${client.planName}`].join(" · ");
}

/** O que falta para poder gerar; `null` = pronto. */
export function missingFilter(input: {
  clientId: string | null;
  period: ClientReportPeriodId;
  from: string;
  to: string;
}): string | null {
  if (!input.clientId) return "Escolha um cliente.";
  if (input.period === "custom") {
    if (!input.from || !input.to) return "Preencha a data inicial e a final.";
    if (input.from > input.to) return "A data final precisa ser igual ou depois da inicial.";
  }
  return null;
}

export interface ReportExplanation {
  title: string;
  value: string;
  what: string;
  how: string;
  source: string;
}

/** "Ver a conta": o que é, a conta com os números deste relatório e de onde veio. */
export function explainReport(r: ClientReport): ReportExplanation[] {
  const { totals: t, settings: s } = r;
  const before = periodText(r.period.previous.from, r.period.previous.to);
  const estimated =
    r.estimatedCount > 0
      ? ` ${plural(r.estimatedCount, "vaga antiga não tem", "vagas antigas não têm")} os valores gravados: ali a conta é 80% freelancer e 20% taxa.`
      : "";
  const ended = t.completed > 0;
  return [
    {
      title: "Vagas abertas",
      value: String(t.open),
      what: "Todas as vagas do cliente com turno no período e que já começaram: concluídas, canceladas, com falta e sem freelancer.",
      how: `${t.completed} concluídas + ${r.notCompleted.count} não concluídas = ${t.open}. Ficam de fora as vagas de teste, as com turno no futuro e as apagadas pelo cliente sem ter escolhido ninguém.`,
      source: "Data do turno de cada vaga, no horário de Brasília. Conta diferente da de \"Vagas do período\" do painel, que inclui os turnos que ainda vão acontecer e tira as vagas canceladas logo depois de criadas.",
    },
    {
      title: "Vagas concluídas",
      value: String(t.completed),
      what: "Vagas em que o serviço aconteceu e foi encerrado.",
      how: `É a mesma regra de "concluída" do painel. No período anterior (${before}) foram ${r.previous.completed}.`,
      source: "Situação do serviço gravada na vaga.",
    },
    {
      title: "Eficiência",
      value: t.efficiencyPct === null ? "–" : reportPct(t.efficiencyPct),
      what: "De cada 100 vagas abertas, quantas foram concluídas.",
      how:
        t.efficiencyPct === null
          ? "Sem vagas no período não há conta."
          : `${t.completed} ÷ ${t.open} × 100 = ${reportPct(t.efficiencyPct)}. Meta: ${reportPct(s.efficiencyGoalPct)}.`,
      source: "Os dois números acima. A meta fica em Configurações > Regras.",
    },
    {
      title: "Faturamento",
      value: reportMoney(t.freelancerCents),
      what: "O que é pago aos freelancers nas vagas concluídas, sem taxas.",
      how: `Soma do valor do freelancer de ${plural(t.completed, "vaga concluída", "vagas concluídas")}.${estimated}`,
      source: "Valor gravado em cada vaga na contratação.",
    },
    {
      title: "Receita para o Freela",
      value: reportMoney(t.feeCents),
      what: "Só a taxa de serviço das vagas concluídas, já com o desconto do plano.",
      how: `Soma da taxa de ${plural(t.completed, "vaga concluída", "vagas concluídas")}. Não entram a taxa do Pix, o seguro, a vaga extra e a mensalidade.${estimated}`,
      source: "Taxa gravada em cada vaga, com o percentual do dia da contratação.",
    },
    {
      title: "Ticket médio",
      value: t.ticketCents === null ? "–" : reportMoney(t.ticketCents),
      what: "Quanto o cliente paga ao freelancer, em média, por vaga concluída.",
      how:
        ended && t.ticketCents !== null && t.feePerVacancyCents !== null
          ? `${reportMoney(t.freelancerCents)} ÷ ${t.completed} = ${reportMoney(t.ticketCents)}. "Freela por vaga" é ${reportMoney(t.feeCents)} ÷ ${t.completed} = ${reportMoney(t.feePerVacancyCents)}.`
          : "Sem vaga concluída não há conta.",
      source: "Faturamento, receita e vagas concluídas deste relatório.",
    },
    {
      title: "Faltas",
      value: String(r.noShows.count),
      what: "Vagas em que o freelancer confirmado não foi e o serviço não aconteceu.",
      how:
        (r.noShows.ratePct === null
          ? "Sem vagas no período não há taxa."
          : `${r.noShows.count} ÷ ${t.open} × 100 = ${reportPct(r.noShows.ratePct)} das vagas abertas.`) +
        (r.noShows.covered > 0
          ? ` Mais ${plural(r.noShows.covered, "falta foi coberta", "faltas foram cobertas")} por outro freelancer: a vaga foi concluída e não entra neste número.`
          : ""),
      source:
        "Faltas registradas na vaga. O motivo ainda não é gravado em opções fixas: quando a pessoa avisou, aparece \"Desistiu em cima da hora\"; nas outras, \"Sem dado\".",
    },
    {
      title: "Avaliações",
      value: `${ratingText(r.ratings.store.average)} e ${ratingText(r.ratings.freelancers.average)}`,
      what: "Média das notas que os freelancers deram à loja e das que a loja deu aos freelancers.",
      how: `Média simples de ${plural(r.ratings.store.count, "nota", "notas")} da loja e de ${plural(r.ratings.freelancers.count, "nota", "notas")} dos freelancers.`,
      source: "Avaliações das vagas com turno no período, mesmo que a nota tenha sido dada depois.",
    },
    {
      title: "Ocorrências de jornada",
      value: String(r.occurrences.rows.length + r.occurrences.more),
      what: `Freelancers que atuaram em ${s.weekDays} ou mais dias da mesma semana nesta loja.`,
      how: `Conta dias diferentes, de segunda a domingo, e olha a semana inteira mesmo que parte dela fique fora do período. Com ${plural(s.habitualWeeks, "semana", "semanas")} ou mais a situação é "Habitual"; com menos, "Atenção".`,
      source:
        "Vagas concluídas do cliente. \"Passou da jornada\" sai \"sem dado\" porque a hora real de saída não é gravada. A regra é provisória, até o jurídico validar, e fica em Configurações > Regras.",
    },
    {
      title: "Comparação",
      value: before,
      what: "O período usado em \"sobre o período anterior\".",
      how: `Nele foram ${plural(r.previous.open, "vaga aberta", "vagas abertas")}, ${plural(r.previous.completed, "concluída", "concluídas")} e ${reportMoney(r.previous.freelancerCents)} de faturamento. Com menos de 3 vagas no período, sai a diferença em reais no lugar da porcentagem.`,
      source: "As mesmas regras, aplicadas ao período anterior.",
    },
  ];
}

// ---------- Busca de cliente ----------

export interface ClientMatch {
  client: ReportClient;
  /** O que casou quando não foi o nome (outro nome ou CNPJ), para a segunda linha da lista. */
  also: string | null;
}

export const isClientEligible = (c: Pick<ReportClient, "eligible">): boolean => c.eligible !== false;

const onlyDigits = (text: string) => text.replace(/\D/g, "");

function formatDocument(digits: string): string {
  return digits.length === 14 ? digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : digits;
}

/**
 * Cada palavra digitada pode casar em qualquer campo: nome, cidade, UF, outros nomes (razão social, rede, responsável)
 * ou CNPJ, com ou sem pontuação. Quem pode ser escolhido vem antes; dentro de cada grupo vale a ordem da API.
 */
export function searchClients(clients: ReportClient[], text: string): ClientMatch[] {
  const words = normalizeText(text).split(/\s+/).filter(Boolean);
  const found: ClientMatch[] = [];
  for (const client of clients) {
    const base = normalizeText(`${client.name} | ${client.city ?? ""} | ${client.uf ?? ""}`);
    const others = (client.otherNames ?? []).map((n) => ({ name: n, hay: normalizeText(n) }));
    const doc = client.document ? onlyDigits(client.document) : "";
    const inDoc = (w: string) => {
      if (!doc) return false;
      const typed = /^[\d.\-/]+$/.test(w) ? onlyDigits(w) : "";
      return doc.includes(w) || (typed !== "" && doc.includes(typed));
    };
    const fromBase = (w: string) => base.includes(w);
    const fromOthers = (w: string) => others.some((o) => o.hay.includes(w));
    if (!words.every((w) => fromBase(w) || fromOthers(w) || inDoc(w))) continue;
    const extra = words.filter((w) => !fromBase(w));
    const other = extra.length > 0 ? others.find((o) => extra.some((w) => o.hay.includes(w))) : undefined;
    const also = other ? other.name : extra.some(inDoc) ? `CNPJ ${formatDocument(doc)}` : null;
    found.push({ client, also });
  }
  return [...found.filter((m) => isClientEligible(m.client)), ...found.filter((m) => !isClientEligible(m.client))];
}

export const CLIENT_SEARCH_PLACEHOLDER = "Busque por nome, razão social, CNPJ ou cidade";
export const CLIENT_SEARCH_EMPTY = "Nenhum cliente encontrado. Tente o nome da loja, a razão social, o CNPJ ou a cidade.";

export function clientIneligibleText(client: Pick<ReportClient, "planName">): string {
  return `O plano ${client.planName} não gera este relatório.`;
}
