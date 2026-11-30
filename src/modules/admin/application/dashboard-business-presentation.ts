import type { DashboardIndicators2 } from "../infrastructure/dashboard-api";
import {
  formatCurrencyCents,
  formatDecimal,
  formatInteger,
  formatPercent,
  type DashboardCardModel,
} from "./dashboard-presentation";

/**
 * Cards dos indicadores de negócio (pedido do Diego, 25/11/2026): ticket médio, contratação média e
 * receita média por contratante, conversão, recorrência, margem bruta e concluídas sobre válidas.
 * Nenhuma conta nova acontece aqui: a API manda cada número e cada razão pronta; a tela só formata
 * e monta a frase do "Ver a conta" (o que é, a conta com os números e de onde veio).
 */

const NOTE = "contas internas e vagas de QA (cargo Teste) ficam fora";
const PROPOSED = "Definição proposta, ainda a confirmar com o Diego.";
const SERVICE_BASE =
  "Vagas de Empresa + Casa pela data do serviço (o dia, em Brasília, em que o turno começa)";

const pluralize = (n: number, one: string, many: string) => (n === 1 ? one : many);
const pctLine = (r: { numerator: number; denominator: number; value: number | null }) =>
  `${formatInteger(r.numerator)} de ${formatInteger(r.denominator)} (${formatPercent(r.value)})`;

export type BusinessCard = DashboardCardModel & {
  /** `tickets` abre a tabela de ticket por contratante. */
  opens?: "tickets";
};

export function buildBusinessCards(ind: DashboardIndicators2): BusinessCard[] {
  const label = ind.period.label;
  const prevLabel = ind.period.previousLabel;
  const b = ind.billing;
  const meta = (previousText: string) => ({
    meta: `${label} · antes: ${previousText} em ${prevLabel}`,
    metaColor: "text-[#737373]",
  });

  const ticket: BusinessCard = {
    id: "B-TICKET",
    opens: "tickets",
    title: "Ticket médio",
    value: formatCurrencyCents(b.current.averageTicketCents),
    caption: `${formatCurrencyCents(b.current.cents)} em ${formatInteger(b.current.vacancies)} ${pluralize(b.current.vacancies, "vaga paga", "vagas pagas")}`,
    ...meta(formatCurrencyCents(b.previous.averageTicketCents)),
    details: {
      calc: `${formatCurrencyCents(b.current.cents)} pagos pelas empresas ÷ ${formatInteger(b.current.vacancies)} vagas pagas com serviço em ${label} = ${formatCurrencyCents(b.current.averageTicketCents)}. Desde o início: ${formatCurrencyCents(b.allTime.cents)} ÷ ${formatInteger(b.allTime.vacancies)} vagas = ${formatCurrencyCents(b.allTime.averageTicketCents)}. Toque em "Ver o ticket por contratante" para a lista de cada empresa.`,
      source: `Pagamentos concluídos (estornado sai) das vagas com serviço no período. Uma vaga com dois pagamentos conta uma vez. ${SERVICE_BASE}; ${NOTE}.`,
    },
  };

  const h = ind.hiring.current;
  const hp = ind.hiring.previous;
  const hiring: BusinessCard = {
    id: "B-HIRING",
    title: "Contratação média",
    value: formatDecimal(h.vacanciesPerContractor.value, 1),
    caption: `${formatInteger(h.vacanciesPerContractor.numerator)} vagas pagas ÷ ${formatInteger(h.vacanciesPerContractor.denominator)} ${pluralize(h.vacanciesPerContractor.denominator, "contratante", "contratantes")}`,
    ...meta(formatDecimal(hp.vacanciesPerContractor.value, 1)),
    details: {
      calc: `${formatInteger(h.vacanciesPerContractor.numerator)} vagas pagas com serviço em ${label} ÷ ${formatInteger(h.vacanciesPerContractor.denominator)} contratantes que pagaram ao menos uma = ${formatDecimal(h.vacanciesPerContractor.value, 1)} vagas por contratante. A unidade é a vaga (a mesma do ticket médio); o card "Contratação média por contratante" mais abaixo conta freelancers contratados.`,
      source: `Pagamentos concluídos por contratante (Empresa + Casa, cada usuário uma vez). ${SERVICE_BASE}; ${NOTE}. ${PROPOSED}`,
    },
  };

  const revenue: BusinessCard = {
    id: "B-REVENUE",
    title: "Receita média por contratante",
    value: formatCurrencyCents(h.revenuePerContractorCents),
    caption: `Receita do app por contratante: ${formatCurrencyCents(h.appRevenuePerContractorCents)}`,
    ...meta(formatCurrencyCents(hp.revenuePerContractorCents)),
    details: {
      calc: `Contratação média ${formatDecimal(h.vacanciesPerContractor.value, 1)} × ticket médio ${formatCurrencyCents(b.current.averageTicketCents)} = ${formatCurrencyCents(h.revenuePerContractorCents)}. Conferência: ${formatCurrencyCents(b.current.cents)} pagos ÷ ${formatInteger(b.current.contractors)} contratantes = ${formatCurrencyCents(h.revenuePerContractorCheckCents)}. Da parte do Freela nesse valor: ${formatCurrencyCents(h.appRevenuePerContractorCents)} por contratante.`,
      source: `Conta do Diego (contratação média × ticket médio) sobre os pagamentos concluídos do período; ${NOTE}. ${PROPOSED}`,
    },
  };

  const cc = ind.conversion.contractor;
  const convContractor: BusinessCard = {
    id: "B-CONV-CT",
    title: "Conversão do contratante",
    value: formatPercent(cc.current.value),
    caption: `${pctLine(cc.current)} pagaram a 1ª vaga`,
    ...meta(formatPercent(cc.previous.value)),
    details: {
      calc: `Das ${formatInteger(cc.current.denominator)} empresas cadastradas em ${label}, ${formatInteger(cc.current.numerator)} já pagaram ao menos uma vaga = ${formatPercent(cc.current.value)}. Quem se cadastrou nos últimos dias ainda pode pagar.`,
      source: `Cadastro de contratante (data do primeiro cadastro do usuário, Empresa ou Casa) cruzado com pagamentos concluídos até agora; ${NOTE}. ${PROPOSED}`,
    },
  };

  const fc = ind.conversion.freelancer.current;
  const fp = ind.conversion.freelancer.previous;
  const convFreelancer: BusinessCard = {
    id: "B-CONV-FL",
    title: "Conversão do freelancer",
    value: formatPercent(fc.served.value),
    caption: `${formatInteger(fc.registered)} cadastrados → ${pctLine(fc.released)} liberados → ${pctLine(fc.served)} com o 1º serviço`,
    ...meta(formatPercent(fp.served.value)),
    details: {
      calc: `Cadastrados em ${label}: ${formatInteger(fc.registered)}. Liberados (aula/orientação aprovada): ${pctLine(fc.released)}. Com o 1º serviço concluído: ${pctLine(fc.served)}. O número grande é o último degrau (cadastrado → 1º serviço).`,
      source: `Cadastro global de freelancers, status da orientação e candidatura aceita em vaga com serviço concluído (Empresa + Casa); ${NOTE}. A safra recente ainda pode avançar. ${PROPOSED}`,
    },
  };

  const rc = ind.recurrence.current;
  const recurrence: BusinessCard = {
    id: "B-RECURRENCE",
    title: "Recorrência",
    value: formatPercent(rc.value),
    caption: `${pctLine({ numerator: rc.recurring, denominator: rc.denominator, value: rc.value })} voltaram`,
    ...meta(formatPercent(ind.recurrence.previous.value)),
    details: {
      calc: `${formatInteger(rc.recurring)} contratantes com vaga paga em 2 ou mais meses diferentes ÷ ${formatInteger(rc.denominator)} contratantes com alguma vaga paga até o fim de ${label} = ${formatPercent(rc.value)}.`,
      source: `Pagamentos concluídos agrupados pelo mês (Brasília) do serviço, Empresa + Casa, desde o início até o fim do período; ${NOTE}. ${PROPOSED}`,
    },
  };

  const mg = ind.margin.current;
  const lines = (list: { label: string; cents: number; detail: string }[]) =>
    list.map((l) => `${l.label} ${formatCurrencyCents(l.cents)} (${l.detail})`).join("; ");
  const margin: BusinessCard = {
    id: "B-MARGIN",
    title: "Margem bruta",
    value: formatPercent(mg.margin.value),
    caption: `Receita ${formatCurrencyCents(mg.revenueCents)} − custos ${formatCurrencyCents(mg.costCents)} = ${formatCurrencyCents(mg.marginCents)}`,
    ...meta(formatPercent(ind.margin.previous.margin.value)),
    details: {
      calc: `(receita do app ${formatCurrencyCents(mg.revenueCents)} − custos diretos ${formatCurrencyCents(mg.costCents)}) ÷ receita do app = ${formatPercent(mg.margin.value)}. Receita: ${lines(mg.revenueLines)}. Custos medidos: ${lines(mg.costLines)}.${mg.notMeasured.length > 0 ? ` Ainda NÃO medidos (não entram na conta): ${mg.notMeasured.join("; ")}.` : ""}`,
      source: `Pagamentos concluídos, mensalidades pagas, NFS-e emitidas e bônus pagos no banco; taxa Pix de R$ 0,85 e NFS-e de R$ 0,49 por unidade (valores fixos, mesma aproximação do painel financeiro); ${NOTE}. ${PROPOSED}`,
    },
  };

  const v = ind.validVacancies.current;
  const vp = ind.validVacancies.previous;
  const valid: BusinessCard = {
    id: "B-VALID",
    listGroup: "VALID",
    title: "Concluídas sobre vagas válidas",
    value: formatPercent(v.completedOfValid.value),
    caption: `${formatInteger(v.completed)} de ${formatInteger(v.valid)} vagas válidas${v.notYetDone > 0 ? ` · ${formatInteger(v.notYetDone)} ainda ${pluralize(v.notYetDone, "vai acontecer", "vão acontecer")}` : ""}`,
    ...meta(formatPercent(vp.completedOfValid.value)),
    details: {
      calc: `${formatInteger(v.official)} vagas oficiais − ${formatInteger(v.cancelled)} ${pluralize(v.cancelled, "cancelada", "canceladas")} = ${formatInteger(v.valid)} válidas. ${formatInteger(v.completed)} concluídas ÷ ${formatInteger(v.valid)} válidas = ${formatPercent(v.completedOfValid.value)}. Exemplo: dia com 5 vagas e 1 cancelada, as outras 4 concluídas = 4 de 4 (100%).${v.notYetDone > 0 ? " Vaga que ainda vai acontecer ou está em andamento entra nas válidas e ainda não está concluída." : ""}`,
      source: `Cancelada = a empresa cancelou depois de escolher, escolheu e não pagou, ou o suporte/sistema cancelou. ${SERVICE_BASE}, na situação de agora; sem as vagas falsas e as de teste. ${PROPOSED}`,
    },
  };

  return [ticket, valid, hiring, revenue, convContractor, convFreelancer, recurrence, margin];
}

