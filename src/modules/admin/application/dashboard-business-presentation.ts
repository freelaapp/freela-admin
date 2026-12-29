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
 *
 * Desde 02/12/2026 (pedido do Denner) a API conta só as vagas cujo serviço já começou e manda o
 * bloco `cutoff`. Com ele, os textos dizem que as vagas futuras ficam fora até a hora do serviço;
 * sem ele (API antiga, janela de deploy), os textos ficam como eram. O rótulo do período vem
 * pronto da API ("dezembro/2026 (até agora)"); a tela não monta rótulo.
 *
 * Desde 15/12/2026 (decisão do Denner) o dinheiro segue a regra única do Gestão de Time: só serviço
 * concluído, pelo dia em que terminou, e o que foi pago fora disso vem em `billing.notCompleted`
 * (`buildBillingCards`). Sem esse bloco (API antiga), os textos do dinheiro ficam os de antes.
 */

const NOTE = "contas internas e vagas de QA (cargo Teste) ficam fora";
const PROPOSED = "Definição proposta, ainda a confirmar com o Diego.";
const SERVICE_BASE =
  "Vagas de Empresa + Casa pela data do serviço (o dia, em Brasília, em que o turno começa)";

/** Frase dos cards com a API nova: só vagas cujo serviço já começou. */
const STARTED_ONLY =
  "só as vagas cujo serviço já começou (em andamento ou que já aconteceram); as que ainda vão acontecer ficam fora até a hora do serviço";

/** Frases do dinheiro com a regra única (15/12/2026). */
const DONE_ONLY =
  "só serviço concluído, pelo dia (em Brasília) em que terminou, a mesma regra do Gestão de Time; falta com estorno não é serviço concluído";

const pluralize = (n: number, one: string, many: string) => (n === 1 ? one : many);
const pctLine = (r: { numerator: number; denominator: number; value: number | null }) =>
  `${formatInteger(r.numerator)} de ${formatInteger(r.denominator)} (${formatPercent(r.value)})`;

/** Ticket com a API nova: quantas vagas pagas com serviço ainda por vir ficaram fora. */
const futurePaidText = (n: number) =>
  n > 0
    ? ` ${pluralize(n, "Ficou", "Ficaram")} fora ${formatInteger(n)} ${pluralize(n, "vaga paga", "vagas pagas")} do período com serviço ainda por vir; ${pluralize(n, "ela entra", "elas entram")} na conta na hora do serviço.`
    : "";

export type BusinessCard = DashboardCardModel & {
  /** `tickets` abre a tabela de ticket por contratante. */
  opens?: "tickets";
  /** Frase a mais no topo da lista de vagas que o card abre. */
  listNote?: string;
};

const HOW_TO_READ = "Toque em “Ver a conta” para saber o que é cada número, a conta e de onde veio.";

/**
 * Linha logo abaixo do título "Indicadores principais". Sem os dados ainda, ou com a API antiga
 * (sem `cutoff`), o texto de antes.
 */
export function businessIndicatorsSubtitle(ind?: DashboardIndicators2): string {
  const base = "Pelo que as empresas pagaram, na data do serviço do período escolhido.";
  if (ind?.billing.notCompleted)
    return `Dinheiro: só serviço concluído, pelo dia em que terminou (a mesma regra do Gestão de Time); o que já foi pago e ainda não aconteceu aparece separado. Vagas válidas: pela data do serviço, só as que já começaram. ${HOW_TO_READ}`;
  if (!ind?.cutoff) return `${base} ${HOW_TO_READ}`;
  return `${base} Só entram as vagas cujo serviço já começou (em andamento ou que já aconteceram): as vagas que ainda vão acontecer ficam fora da conta até a hora do serviço. ${HOW_TO_READ}`;
}

/**
 * A linha do dinheiro do período: o faturamento e, separado, o que foi pago e ainda não é faturamento.
 * Vazia com a API antiga, que misturava os três.
 */
export function buildBillingCards(ind: DashboardIndicators2): BusinessCard[] {
  const b = ind.billing;
  const rest = b.notCompleted;
  if (!rest) return [];
  const label = ind.period.label;
  const vacancies = (n: number) => `${formatInteger(n)} ${pluralize(n, "vaga", "vagas")}`;
  const gray = "text-[#737373]";
  const base = `Pagamentos concluídos (estornado sai) de Empresa + Casa`;
  return [
    {
      id: "B-BILLING",
      title: "Faturamento",
      value: formatCurrencyCents(b.current.cents),
      caption: `${formatInteger(b.current.vacancies)} ${pluralize(b.current.vacancies, "vaga concluída", "vagas concluídas")} · receita do app ${formatCurrencyCents(b.appRevenueCents.current)}`,
      meta: `${label} · antes: ${formatCurrencyCents(b.previous.cents)} em ${ind.period.previousLabel}`,
      metaColor: gray,
      details: {
        calc: `${formatCurrencyCents(b.current.cents)} = soma do que as empresas pagaram por ${vacancies(b.current.vacancies)} com serviço concluído em ${label}. A vaga entra no dia em que o serviço terminou, não no dia em que foi paga. Da parte do Freela nesse valor: ${formatCurrencyCents(b.appRevenueCents.current)}. Desde o início: ${formatCurrencyCents(b.allTime.cents)} em ${vacancies(b.allTime.vacancies)}.`,
        source: `${base}, ${DONE_ONLY}; ${NOTE}.`,
      },
    },
    {
      id: "B-PAID-UPCOMING",
      title: "Já pago, ainda vai acontecer",
      value: formatCurrencyCents(rest.upcoming.cents),
      caption: `${vacancies(rest.upcoming.vacancies)} com serviço por vir`,
      meta: "Fora do faturamento até o serviço terminar",
      metaColor: gray,
      details: {
        calc: `${formatCurrencyCents(rest.upcoming.cents)} = o que as empresas já pagaram por ${vacancies(rest.upcoming.vacancies)} do período cujo serviço ainda não começou. Entra no faturamento no dia em que o serviço terminar.`,
        source: `${base}, pela data de início do serviço; ${NOTE}.`,
      },
    },
    {
      id: "B-PAID-STARTED",
      title: "Pago, sem serviço concluído",
      value: formatCurrencyCents(rest.started.cents),
      caption: `${vacancies(rest.started.vacancies)} com a hora de início já passada`,
      meta: "Fora do faturamento",
      metaColor: gray,
      details: {
        calc: `${formatCurrencyCents(rest.started.cents)} = o que as empresas pagaram por ${vacancies(rest.started.vacancies)} do período que já ${pluralize(rest.started.vacancies, "passou", "passaram")} da hora de início e ainda não ${pluralize(rest.started.vacancies, "tem", "têm")} serviço concluído: em andamento, turno acabado sem presença confirmada, ou falta e cancelamento com o estorno por sair. Se o serviço for concluído, entra no faturamento; se o dinheiro for devolvido, sai daqui.`,
        source: `${base}, pela data de início do serviço; ${NOTE}.`,
      },
    },
  ];
}

export function buildBusinessCards(ind: DashboardIndicators2): BusinessCard[] {
  const label = ind.period.label;
  const prevLabel = ind.period.previousLabel;
  const b = ind.billing;
  /** API nova (02/12/2026): só vagas cujo serviço já começou. */
  const cutoff = ind.cutoff;
  const started = cutoff !== undefined;
  /** API de 15/12/2026: dinheiro só de serviço concluído, pelo dia em que terminou. */
  const doneRule = b.notCompleted !== undefined;
  const meta = (previousText: string) => ({
    meta: `${label} · antes: ${previousText} em ${prevLabel}`,
    metaColor: "text-[#737373]",
  });

  const ticket: BusinessCard = {
    id: "B-TICKET",
    opens: "tickets",
    title: "Ticket médio",
    value: formatCurrencyCents(b.current.averageTicketCents),
    caption: `${formatCurrencyCents(b.current.cents)} em ${formatInteger(b.current.vacancies)} ${doneRule ? pluralize(b.current.vacancies, "vaga concluída", "vagas concluídas") : pluralize(b.current.vacancies, "vaga paga", "vagas pagas")}`,
    ...meta(formatCurrencyCents(b.previous.averageTicketCents)),
    details: doneRule
      ? {
          calc: `Faturamento ${formatCurrencyCents(b.current.cents)} ÷ ${formatInteger(b.current.vacancies)} ${pluralize(b.current.vacancies, "vaga", "vagas")} com serviço concluído em ${label} = ${formatCurrencyCents(b.current.averageTicketCents)}. Desde o início: ${formatCurrencyCents(b.allTime.cents)} ÷ ${formatInteger(b.allTime.vacancies)} vagas concluídas = ${formatCurrencyCents(b.allTime.averageTicketCents)}. Toque em "Ver o ticket por contratante" para a lista de cada empresa.`,
          source: `Pagamentos concluídos (estornado sai) de Empresa + Casa, ${DONE_ONLY}. Uma vaga com dois pagamentos conta uma vez; ${NOTE}.`,
        }
      : started
      ? {
          calc: `${formatCurrencyCents(b.current.cents)} pagos pelas empresas ÷ ${formatInteger(b.current.vacancies)} ${pluralize(b.current.vacancies, "vaga paga", "vagas pagas")} com o serviço já começado em ${label} = ${formatCurrencyCents(b.current.averageTicketCents)}.${futurePaidText(cutoff.futurePaidVacancies)} Desde o início: ${formatCurrencyCents(b.allTime.cents)} ÷ ${formatInteger(b.allTime.vacancies)} vagas cujo serviço já começou = ${formatCurrencyCents(b.allTime.averageTicketCents)}. Toque em "Ver o ticket por contratante" para a lista de cada empresa.`,
          source: `Pagamentos concluídos (estornado sai) das vagas com serviço no período, ${STARTED_ONLY}. Uma vaga com dois pagamentos conta uma vez. ${SERVICE_BASE}; ${NOTE}.`,
        }
      : {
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
    caption: `${formatInteger(h.vacanciesPerContractor.numerator)} vagas ${doneRule ? "concluídas" : "pagas"} ÷ ${formatInteger(h.vacanciesPerContractor.denominator)} ${pluralize(h.vacanciesPerContractor.denominator, "contratante", "contratantes")}`,
    ...meta(formatDecimal(hp.vacanciesPerContractor.value, 1)),
    details: doneRule
      ? {
          calc: `${formatInteger(h.vacanciesPerContractor.numerator)} vagas pagas com serviço concluído em ${label} ÷ ${formatInteger(h.vacanciesPerContractor.denominator)} contratantes com ao menos uma delas = ${formatDecimal(h.vacanciesPerContractor.value, 1)} vagas por contratante. A unidade é a vaga (a mesma do ticket médio); o card "Contratação média por contratante" mais abaixo conta freelancers contratados.`,
          source: `Pagamentos concluídos por contratante (Empresa + Casa, cada usuário uma vez), ${DONE_ONLY}; ${NOTE}. ${PROPOSED}`,
        }
      : started
      ? {
          calc: `${formatInteger(h.vacanciesPerContractor.numerator)} vagas pagas com o serviço já começado em ${label} ÷ ${formatInteger(h.vacanciesPerContractor.denominator)} contratantes que pagaram ao menos uma delas = ${formatDecimal(h.vacanciesPerContractor.value, 1)} vagas por contratante. A unidade é a vaga (a mesma do ticket médio); o card "Contratação média por contratante" mais abaixo conta freelancers contratados.`,
          source: `Pagamentos concluídos por contratante (Empresa + Casa, cada usuário uma vez), ${STARTED_ONLY}. ${SERVICE_BASE}; ${NOTE}. ${PROPOSED}`,
        }
      : {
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
      calc: `Contratação média ${formatDecimal(h.vacanciesPerContractor.value, 1)} × ticket médio ${formatCurrencyCents(b.current.averageTicketCents)} = ${formatCurrencyCents(h.revenuePerContractorCents)}. Conferência: ${formatCurrencyCents(b.current.cents)} pagos ÷ ${formatInteger(b.current.contractors)} contratantes = ${formatCurrencyCents(h.revenuePerContractorCheckCents)}. Da parte do Freela nesse valor: ${formatCurrencyCents(h.appRevenuePerContractorCents)} por contratante.${started && !doneRule ? " Só entram as vagas cujo serviço já começou." : ""}`,
      source: doneRule
        ? `Conta do Diego (contratação média × ticket médio) sobre o faturamento do período, ${DONE_ONLY}; ${NOTE}. ${PROPOSED}`
        : started
        ? `Conta do Diego (contratação média × ticket médio) sobre os pagamentos concluídos do período, ${STARTED_ONLY}; ${NOTE}. ${PROPOSED}`
        : `Conta do Diego (contratação média × ticket médio) sobre os pagamentos concluídos do período; ${NOTE}. ${PROPOSED}`,
    },
  };

  const cc = ind.conversion.contractor;
  const convContractor: BusinessCard = {
    id: "B-CONV-CT",
    title: "Conversão do contratante",
    value: formatPercent(cc.current.value),
    caption: started
      ? `${pctLine(cc.current)} com vaga paga que já começou`
      : `${pctLine(cc.current)} pagaram a 1ª vaga`,
    ...meta(formatPercent(cc.previous.value)),
    details: started
      ? {
          calc: `Das ${formatInteger(cc.current.denominator)} empresas cadastradas em ${label}, ${formatInteger(cc.current.numerator)} já tiveram ao menos uma vaga paga cujo serviço já começou = ${formatPercent(cc.current.value)}. A empresa que só pagou vaga que ainda vai acontecer passa a contar na hora do serviço; quem se cadastrou nos últimos dias ainda pode pagar.`,
          source: `Cadastro de contratante (data do primeiro cadastro do usuário, Empresa ou Casa) cruzado com os pagamentos concluídos até agora de vagas cujo serviço já começou; ${NOTE}. ${PROPOSED}`,
        }
      : {
          calc: `Das ${formatInteger(cc.current.denominator)} empresas cadastradas em ${label}, ${formatInteger(cc.current.numerator)} já pagaram ao menos uma vaga = ${formatPercent(cc.current.value)}. Quem se cadastrou nos últimos dias ainda pode pagar.`,
          source: `Cadastro de contratante (data do primeiro cadastro do usuário, Empresa ou Casa) cruzado com pagamentos concluídos até agora; ${NOTE}. ${PROPOSED}`,
        },
  };

  const fc = ind.conversion.freelancer.current;
  const fp = ind.conversion.freelancer.previous;
  // Cartão ddc518f7: com a aula fora de uso, "liberados" é sempre zero e sai da conta. Sem o campo
  // (API anterior), fica como era.
  const aulaEmUso = ind.conversion.freelancer.orientationInUse !== false;
  const releasedStep = aulaEmUso ? ` → ${pctLine(fc.released)} liberados` : "";
  const releasedCalc = aulaEmUso ? ` Liberados (aula/orientação aprovada): ${pctLine(fc.released)}.` : "";
  const releasedSource = aulaEmUso ? ", status da orientação" : "";
  const convFreelancer: BusinessCard = {
    id: "B-CONV-FL",
    title: "Conversão do freelancer",
    value: formatPercent(fc.served.value),
    caption: `${formatInteger(fc.registered)} cadastrados${releasedStep} → ${pctLine(fc.served)} com o 1º serviço`,
    ...meta(formatPercent(fp.served.value)),
    details: {
      calc: `Cadastrados em ${label}: ${formatInteger(fc.registered)}.${releasedCalc} Com o 1º serviço concluído: ${pctLine(fc.served)}. O número grande é o último degrau (cadastrado → 1º serviço).`,
      source: `Cadastro global de freelancers${releasedSource} e candidatura aceita em vaga com serviço concluído (Empresa + Casa); ${NOTE}. A safra recente ainda pode avançar.${started ? " Vaga que ainda vai acontecer nunca entra aqui: o 1º serviço só conta depois de concluído." : ""} ${PROPOSED}`,
    },
  };

  const rc = ind.recurrence.current;
  const recurrence: BusinessCard = {
    id: "B-RECURRENCE",
    title: "Recorrência",
    value: formatPercent(rc.value),
    caption: `${pctLine({ numerator: rc.recurring, denominator: rc.denominator, value: rc.value })} voltaram`,
    ...meta(formatPercent(ind.recurrence.previous.value)),
    details: doneRule
      ? {
          calc: `${formatInteger(rc.recurring)} contratantes com vaga concluída em 2 ou mais meses diferentes ÷ ${formatInteger(rc.denominator)} contratantes com alguma vaga concluída ${cutoff?.applied ? "até agora" : `até o fim de ${label}`} = ${formatPercent(rc.value)}.`,
          source: `Pagamentos concluídos agrupados pelo mês (Brasília) em que o serviço terminou, Empresa + Casa, desde o início ${cutoff?.applied ? "até agora" : "até o fim do período"}, ${DONE_ONLY}; ${NOTE}. ${PROPOSED}`,
        }
      : started
      ? {
          calc: `${formatInteger(rc.recurring)} contratantes com vaga paga em 2 ou mais meses diferentes ÷ ${formatInteger(rc.denominator)} contratantes com alguma vaga paga ${cutoff.applied ? "até agora" : `até o fim de ${label}`} = ${formatPercent(rc.value)}. Só entram as vagas cujo serviço já começou.`,
          source: `Pagamentos concluídos agrupados pelo mês (Brasília) do serviço, Empresa + Casa, desde o início ${cutoff.applied ? "até agora" : "até o fim do período"}, ${STARTED_ONLY}; ${NOTE}. ${PROPOSED}`,
        }
      : {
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
      source: doneRule
        ? `Pagamentos concluídos das vagas com serviço concluído no período (as mesmas do faturamento), com a NFS-e e o bônus pago de cada uma, e mensalidades pagas no período, pela data do pagamento, com a NFS-e de cada uma; taxa Pix de R$ 0,85 e NFS-e de R$ 0,49 por unidade (valores fixos, mesma aproximação do painel financeiro); ${NOTE}. ${PROPOSED}`
        : started
        ? `Pagamentos concluídos das vagas cujo serviço já começou, com a NFS-e e o bônus pago de cada uma (as vagas que ainda vão acontecer ficam fora até a hora do serviço), e mensalidades pagas no período, pela data do pagamento, com a NFS-e de cada uma; taxa Pix de R$ 0,85 e NFS-e de R$ 0,49 por unidade (valores fixos, mesma aproximação do painel financeiro); ${NOTE}. ${PROPOSED}`
        : `Pagamentos concluídos, mensalidades pagas, NFS-e emitidas e bônus pagos no banco; taxa Pix de R$ 0,85 e NFS-e de R$ 0,49 por unidade (valores fixos, mesma aproximação do painel financeiro); ${NOTE}. ${PROPOSED}`,
    },
  };

  const v = ind.validVacancies.current;
  const vp = ind.validVacancies.previous;
  const cancelledText = `${formatInteger(v.cancelled)} ${pluralize(v.cancelled, "cancelada", "canceladas")}`;
  const ratioText = `${formatInteger(v.completed)} concluídas ÷ ${formatInteger(v.valid)} válidas = ${formatPercent(v.completedOfValid.value)}. Exemplo: dia com 5 vagas e 1 cancelada, as outras 4 concluídas = 4 de 4 (100%).`;
  const cancelledDefinition =
    "Cancelada = a empresa cancelou depois de escolher, escolheu e não pagou, ou o suporte/sistema cancelou.";
  let valid: BusinessCard;
  if (started && v.notCompleted) {
    valid = validByReasonCard(v, v.notCompleted, v.futureValid ?? v.futureExcluded ?? cutoff.futureVacancies, {
      cancelledText,
      cancelledDefinition,
      ...meta(formatPercent(vp.completedOfValid.value)),
    });
  } else if (started) {
    // API nova: `notYetDone` são as vagas cuja hora de início já passou e que ainda não têm
    // desfecho. Não é só "em andamento": entram também o turno que acabou e falta encerrar, a vaga
    // paga sem check-in do freelancer ("Pagas, aguardando o dia" na lista) e a vaga que continua
    // aberta ou aguardando pagamento depois do início. Por isso a legenda usa "sem desfecho", que
    // não contradiz o nome que cada vaga tem na lista e no bloco Vagas.
    const unresolved = v.notYetDone;
    const future = v.futureValid ?? v.futureExcluded ?? cutoff.futureVacancies;
    const captionParts = [`${formatInteger(v.completed)} de ${formatInteger(v.valid)} vagas válidas`];
    if (unresolved > 0) captionParts.push(`${formatInteger(unresolved)} ainda sem desfecho`);
    if (future > 0)
      captionParts.push(
        `${formatInteger(future)} ${pluralize(future, "futura fora da conta", "futuras fora da conta")}`,
      );
    const unresolvedText =
      unresolved > 0
        ? ` ${formatInteger(unresolved)} ${pluralize(unresolved, "vaga já passou da hora de início e ainda não tem desfecho: entra nas válidas e ainda não está concluída", "vagas já passaram da hora de início e ainda não têm desfecho: entram nas válidas e ainda não estão concluídas")}. Entram nesse número: em andamento; turno acabou e falta encerrar; paga e o freelancer ainda sem check-in (na lista, “Pagas, aguardando o dia”); escolhida aguardando pagamento; ainda aberta, com ou sem candidato.`
        : "";
    const futureText =
      future > 0
        ? ` ${formatInteger(future)} ${pluralize(future, "vaga oficial do período ainda não começou e fica", "vagas oficiais do período ainda não começaram e ficam")} fora da conta até a hora do serviço.${cancelledFutureText(v)}`
        : "";
    valid = {
      id: "B-VALID",
      listGroup: "VALID",
      listNote:
        "Só as vagas cujo serviço já começou (a hora de início já passou); as que ainda vão acontecer ficam fora até a hora do serviço. Cada vaga aparece com o mesmo nome do bloco Vagas: aqui, “Pagas, aguardando o dia” é a vaga paga cuja hora de início já passou e o freelancer ainda não fez check-in.",
      title: "Concluídas sobre vagas válidas",
      value: formatPercent(v.completedOfValid.value),
      caption: captionParts.join(" · "),
      ...meta(formatPercent(vp.completedOfValid.value)),
      details: {
        calc: `${formatInteger(v.official)} vagas oficiais cujo serviço já começou − ${cancelledText} = ${formatInteger(v.valid)} válidas. ${ratioText}${unresolvedText}${futureText}`,
        source: `${cancelledDefinition} ${SERVICE_BASE}, na situação de agora; ${STARTED_ONLY}; sem as vagas falsas e as de teste. ${PROPOSED}`,
      },
    };
  } else {
    valid = {
      id: "B-VALID",
      listGroup: "VALID",
      title: "Concluídas sobre vagas válidas",
      value: formatPercent(v.completedOfValid.value),
      caption: `${formatInteger(v.completed)} de ${formatInteger(v.valid)} vagas válidas${v.notYetDone > 0 ? ` · ${formatInteger(v.notYetDone)} ainda ${pluralize(v.notYetDone, "vai acontecer", "vão acontecer")}` : ""}`,
      ...meta(formatPercent(vp.completedOfValid.value)),
      details: {
        calc: `${formatInteger(v.official)} vagas oficiais − ${cancelledText} = ${formatInteger(v.valid)} válidas. ${ratioText}${v.notYetDone > 0 ? " Vaga que ainda vai acontecer ou está em andamento entra nas válidas e ainda não está concluída." : ""}`,
        source: `${cancelledDefinition} ${SERVICE_BASE}, na situação de agora; sem as vagas falsas e as de teste. ${PROPOSED}`,
      },
    };
  }

  return [ticket, valid, hiring, revenue, convContractor, convFreelancer, recurrence, margin];
}

type ValidVacancies = DashboardIndicators2["validVacancies"]["current"];
type NotCompleted = NonNullable<ValidVacancies["notCompleted"]>;

/** As futuras que já nasceram fora da conta por estarem canceladas: a diferença para o número antigo. */
function cancelledFutureText(v: ValidVacancies): string {
  const n = v.futureValid === undefined ? 0 : (v.futureExcluded ?? v.futureValid) - v.futureValid;
  return n > 0
    ? ` ${pluralize(n, "Outra", "Outras")} ${formatInteger(n)} ${pluralize(n, "futura já foi cancelada e não entra", "futuras já foram canceladas e não entram")} nesse número.`
    : "";
}

/** O que é "concluída" (regra pedida pelo Diego em 14/12/2026). */
const COMPLETED_DEFINITION =
  "Concluída = a presença do freelancer foi confirmada (pela empresa no “Compareceu?”, pela régua automática ou pelo suporte) e o pagamento dele foi disparado (na loja que paga por fatura, o dinheiro chega a ele quando a fatura é paga). A avaliação da empresa não entra na conta: ela vem depois da conclusão.";

/**
 * Card "Concluídas sobre vagas válidas" com a API de 14/12/2026, que manda as não concluídas por
 * motivo (`notCompleted`, soma = válidas − concluídas) e quantas concluídas ainda esperam a
 * avaliação da empresa. A conta inteira fica no "Ver a conta": quem olha vê por que cada vaga
 * válida ainda não está concluída.
 */
function validByReasonCard(
  v: ValidVacancies,
  reasons: NotCompleted,
  future: number,
  ctx: { cancelledText: string; cancelledDefinition: string; meta: string; metaColor: string },
): BusinessCard {
  const n = formatInteger;
  const stillRunning = reasons.inProgress + reasons.notStarted;
  const captionParts = [`${n(v.completed)} de ${n(v.valid)} vagas válidas`];
  if (reasons.awaitingAttendance > 0)
    captionParts.push(`${n(reasons.awaitingAttendance)} sem presença confirmada`);
  if (stillRunning > 0) captionParts.push(`${n(stillRunning)} ainda sem desfecho`);
  if (future > 0)
    captionParts.push(`${n(future)} ${pluralize(future, "futura fora da conta", "futuras fora da conta")}`);

  const waitingEval = v.completedAwaitingEvaluation ?? 0;
  const evalText =
    waitingEval > 0
      ? ` Das ${n(v.completed)} concluídas, ${n(waitingEval)} ${pluralize(waitingEval, "ainda não foi avaliada", "ainda não foram avaliadas")} pela empresa e ${pluralize(waitingEval, "conta", "contam")} igual.`
      : "";

  const lines: string[] = [];
  const add = (count: number, one: string, many: string) => {
    if (count > 0) lines.push(`${n(count)} ${pluralize(count, one, many)}`);
  };
  add(
    reasons.awaitingAttendance,
    "com o turno acabado e sem presença confirmada (o freelancer ainda não recebeu: espera a empresa responder o “Compareceu?” ou o suporte decidir na Fila do suporte)",
    "com o turno acabado e sem presença confirmada (o freelancer ainda não recebeu: esperam a empresa responder o “Compareceu?” ou o suporte decidir na Fila do suporte)",
  );
  add(
    reasons.noShow,
    "falta (freelancer chamado e não foi, inclusive com estorno à empresa)",
    "faltas (freelancer chamado e não foi, inclusive com estorno à empresa)",
  );
  add(reasons.noFreelancer, "sem freelancer", "sem freelancer");
  add(reasons.inProgress, "em andamento", "em andamento");
  add(
    reasons.notStarted,
    "já passou da hora de início e ainda não começou (paga sem check-in, aguardando pagamento ou aberta)",
    "já passaram da hora de início e ainda não começaram (paga sem check-in, aguardando pagamento ou aberta)",
  );
  add(
    reasons.outOfPattern,
    "fora do padrão (situação que já devia ter acabado, como turno acabado há mais de 7 dias sem presença confirmada)",
    "fora do padrão (situação que já devia ter acabado, como turno acabado há mais de 7 dias sem presença confirmada)",
  );
  const notCompleted = v.valid - v.completed;
  const reasonsText =
    notCompleted > 0
      ? ` ${pluralize(notCompleted, "A válida que não está concluída", `As ${n(notCompleted)} válidas que não estão concluídas`)}: ${lines.join("; ")}.`
      : "";
  const futureText =
    future > 0
      ? ` ${n(future)} ${pluralize(future, "vaga oficial do período ainda não começou e fica", "vagas oficiais do período ainda não começaram e ficam")} fora da conta até a hora do serviço.${cancelledFutureText(v)}`
      : "";

  return {
    id: "B-VALID",
    listGroup: "VALID",
    listNote:
      "Só as vagas cujo serviço já começou (a hora de início já passou); as que ainda vão acontecer ficam fora até a hora do serviço. Cada vaga aparece com o mesmo nome do bloco Vagas. A concluída que a empresa ainda não avaliou vem marcada; a avaliação não muda a conta.",
    title: "Concluídas sobre vagas válidas",
    value: formatPercent(v.completedOfValid.value),
    caption: captionParts.join(" · "),
    meta: ctx.meta,
    metaColor: ctx.metaColor,
    details: {
      calc: `${COMPLETED_DEFINITION} ${n(v.official)} vagas oficiais cujo serviço já começou − ${ctx.cancelledText} = ${n(v.valid)} válidas. ${n(v.completed)} concluídas ÷ ${n(v.valid)} válidas = ${formatPercent(v.completedOfValid.value)}.${evalText}${reasonsText}${futureText}`,
      source: `Situação de agora de cada vaga, do serviço e da confirmação de presença, e as avaliações feitas pelas empresas. ${ctx.cancelledDefinition} ${SERVICE_BASE}; ${STARTED_ONLY}; sem as vagas falsas e as de teste. Regra de “concluída” pedida pelo Diego em 14/12/2026.`,
    },
  };
}

