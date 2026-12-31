import type { NotificationEventView, TemplateStatus } from "../infrastructure/notification-events-api";
import { normalizeText } from "./search-text";

export { normalizeText };

/**
 * Como a tela de Configurações organiza as mensagens do WhatsApp oficial (desenho de 07/12/2026):
 * nome e grupo por etapa da vaga, o que vai para "Mais mensagens", o filtro "Precisa de atenção"
 * e a busca. Puro, sem React. Chave desconhecida nunca some: cai em "Outros" com o `label` da API.
 */

export type EventGroupId = "selecao" | "confirmacao" | "suplente" | "chegada" | "pagamento" | "faltas" | "aula" | "outros";

export const EVENT_GROUPS: ReadonlyArray<{ id: EventGroupId; title: string }> = [
  { id: "selecao", title: "Seleção e convite" },
  { id: "confirmacao", title: "Confirmação da vaga" },
  { id: "suplente", title: "Suplente e fila de espera" },
  { id: "chegada", title: "Chegada e presença" },
  { id: "pagamento", title: "Pagamento e nota fiscal" },
  { id: "faltas", title: "Faltas e conta" },
  { id: "aula", title: "Aula obrigatória" },
  { id: "outros", title: "Outros" },
];

const GROUP_TITLE = Object.fromEntries(EVENT_GROUPS.map((g) => [g.id, g.title])) as Record<EventGroupId, string>;

interface CatalogEntry {
  group: EventGroupId;
  /** Nome na tela: o que a pessoa lê, sem sigla. */
  name: string;
}

/** Chave inteira (o W11 existe duas vezes, uma para cada público). */
const CATALOG: Record<string, CatalogEntry> = {
  W35_PRE_SELECIONADO: { group: "selecao", name: "Ainda disponível? (pré-seleção)" },
  W35B_PRE_SELECIONADO_CONFIRMA: { group: "selecao", name: "Ainda disponível? O sim já confirma (pré-seleção)" },
  W37_OPCOES_PRONTAS: { group: "selecao", name: "Opções prontas para escolher" },
  W13_SUGESTAO_AUMENTO: { group: "selecao", name: "Vaga sem candidatos: sugestão de aumento" },
  W42_CONVITE_VAGA_PERTO: { group: "selecao", name: "Convite para vaga perto" },

  W01_VAGA_APROVADA: { group: "confirmacao", name: "Aprovado na vaga: confirme" },
  W28_VAGA_APROVADA_EM_CIMA: { group: "confirmacao", name: "Aprovado em cima da hora: confirme" },
  W02_CONFIRMACAO_ULTIMO_AVISO: { group: "confirmacao", name: "Último aviso para confirmar" },
  W03_VAGA_PERDIDA: { group: "confirmacao", name: "Perdeu a vaga por não confirmar" },
  W18_CONFIRMACAO_DO_DIA: { group: "confirmacao", name: "Você vai mesmo? (no dia ou na véspera)" },
  W19_SEM_CONFIRMACAO_EMPRESA: { group: "confirmacao", name: "Freelancer ainda não confirmou o dia" },
  W08_NINGUEM_CONFIRMOU: { group: "confirmacao", name: "Freelancer não confirmou a vaga" },
  W05_VESPERA_SERVICO: { group: "confirmacao", name: "Amanhã você trabalha" },
  W04_VAGA_CANCELADA: { group: "confirmacao", name: "Sua vaga foi cancelada" },
  W07_FREELANCER_CANCELOU: { group: "confirmacao", name: "Freelancer desistiu" },

  W29_SUPLENTE_DA_VAGA: { group: "suplente", name: "Você é suplente" },
  W20_RESERVA_CHAMADA: { group: "suplente", name: "Suplente chamado: a vaga pode ser sua" },
  W30_LIBERADO_DA_VAGA: { group: "suplente", name: "Não vamos mais precisar de você" },
  W26_SUPLENTE_PRONTIDAO: { group: "suplente", name: "Suplente nº 1: fique de prontidão" },
  W36_LISTA_DE_ESPERA: { group: "suplente", name: "Você está na fila de espera" },
  W31_SUPORTE_ASSUMIU: { group: "suplente", name: "Suporte está cuidando da vaga" },
  W27_TROCA_AUTOMATICA_EMPRESA: { group: "suplente", name: "Chamamos o suplente" },
  W41_APROVAR_SUPLENTE: { group: "suplente", name: "Pedido de OK para chamar o suplente" },

  W38_CHEGADA_JANELA: { group: "chegada", name: "Está chegando? Marque a chegada" },
  W32B_CHEGADA_PENDENTE_CONFERIR: { group: "chegada", name: "Já chegou? (15 min após o início)" },
  W32_CHEGADA_PENDENTE: { group: "chegada", name: "Já chegou? (versão antiga: falta registrada na hora)" },
  W40_CHEGADA_LOTE: { group: "chegada", name: "Chegada da equipe (várias vagas do dia)" },
  W40B_CHEGADA_LOTE_CONFERIR: { group: "chegada", name: "Chegada da equipe, com conferência do suporte" },
  W09A_PRESENCA_CONFIRMAR: { group: "chegada", name: "Compareceu? (o freelancer marcou o início)" },
  W09B_PRESENCA_SEM_INICIO: { group: "chegada", name: "Compareceu? (início não marcado)" },
  W09C_PRESENCA_INICIO_LOCALIZACAO: { group: "chegada", name: "Compareceu? (início pela localização)" },
  W10_PRESENCA_ULTIMO_AVISO: { group: "chegada", name: "Último aviso antes de pagar o freelancer" },
  W06_PRESENCA_CONTESTADA: { group: "chegada", name: "Presença contestada: responda" },

  W15_FATURA_VENCIMENTO: { group: "pagamento", name: "Fatura vence hoje ou amanhã" },
  W14_FATURA_EMITIDA: { group: "pagamento", name: "Fatura disponível" },
  W16_FATURA_ATRASADA: { group: "pagamento", name: "Fatura vencida" },
  W23_FATURA_PAGA: { group: "pagamento", name: "Pagamento da fatura recebido" },
  W24_NOTA_FISCAL_VAGA: { group: "pagamento", name: "Nota fiscal da vaga" },
  W22_NOTA_FISCAL_FATURA: { group: "pagamento", name: "Nota fiscal da fatura" },
  W12_PLANO_VENCENDO: { group: "pagamento", name: "Plano vencendo" },
  W17_MENSALIDADE_PIX: { group: "pagamento", name: "Mensalidade do plano: Pix pronto" },
  W25_NOTA_FISCAL_MENSALIDADE: { group: "pagamento", name: "Nota fiscal da mensalidade" },

  W33_CONSEQUENCIA_APLICADA: { group: "faltas", name: "Falta registrada: um tempo sem se candidatar" },
  OC2_OCORRENCIA_SUSPENSAO: { group: "faltas", name: "Suporte revisou a suspensão" },
  OC3_CONTA_BLOQUEADA: { group: "faltas", name: "Conta bloqueada pelo suporte" },
  OC4_CONTA_LIBERADA: { group: "faltas", name: "Conta liberada pelo suporte" },
  OC1_OCORRENCIA_ADVERTENCIA: { group: "faltas", name: "Advertência pela 1ª falta sem aviso" },

  O1_AULA_CONVITE: { group: "aula", name: "Convite para escolher o horário da aula" },
  O2_AULA_MARCADA: { group: "aula", name: "Aula marcada" },
  O3_AULA_LEMBRETE_24H: { group: "aula", name: "Lembrete: a aula é amanhã" },
  O4_AULA_LEMBRETE_1H: { group: "aula", name: "A aula começa em breve: entrar" },
  O5_AULA_APROVADO: { group: "aula", name: "Cadastro liberado depois da aula" },
  O6_AULA_FALTOU: { group: "aula", name: "Faltou à aula" },
  O7A_AULA_MUDOU: { group: "aula", name: "Horário da aula mudou" },
  O7B_AULA_CANCELADA: { group: "aula", name: "Aula cancelada pelo Freela" },
  O8_AULA_CADASTRO: { group: "aula", name: "Cadastro quase pronto: falta a aula" },

  A01_CODIGO_VERIFICACAO: { group: "outros", name: "Código de verificação (Freela VIP)" },
  W11_CONTRATO_PENDENTE_CONTRATANTE: { group: "outros", name: "Contrato para assinar (empresa)" },
  W11_CONTRATO_PENDENTE_FREELANCER: { group: "outros", name: "Contrato para assinar (freelancer)" },
};

/** Ordem em que o catálogo foi escrito: a ordem das linhas dentro do grupo. */
const CATALOG_ORDER = new Map(Object.keys(CATALOG).map((key, index) => [key, index]));

/** "W13_SUGESTAO_AUMENTO" → "W13": o código que aparece nas conversas e nos documentos. */
export function eventCode(eventKey: string): string {
  return eventKey.split("_")[0] ?? eventKey;
}

export function eventGroupOf(row: Pick<NotificationEventView, "eventKey">): EventGroupId {
  return CATALOG[row.eventKey]?.group ?? "outros";
}

export function eventGroupTitle(group: EventGroupId): string {
  return GROUP_TITLE[group];
}

/** O nome na tela. Sem entrada no catálogo (mensagem nova da API), usa o `label` que a API manda. */
export function eventName(row: Pick<NotificationEventView, "eventKey" | "label">): string {
  return CATALOG[row.eventKey]?.name ?? row.label;
}

/** Ordena como o catálogo; o que não está nele vai ao fim, na ordem que a API mandou. */
export function sortByCatalog<T extends Pick<NotificationEventView, "eventKey">>(rows: T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const ao = CATALOG_ORDER.get(a.row.eventKey) ?? Number.MAX_SAFE_INTEGER;
      const bo = CATALOG_ORDER.get(b.row.eventKey) ?? Number.MAX_SAFE_INTEGER;
      return ao - bo || a.index - b.index;
    })
    .map((x) => x.row);
}

export type MoreReason = "desligada" | "trocada";
export type Placement = { zone: "main" } | { zone: "more"; reason: MoreReason };

/** Versão antiga de um par → a que a substitui quando está ligada. Sem o campo da API (API-4), é fixo aqui. */
export const REPLACED_BY: Readonly<Record<string, string>> = {
  W32_CHEGADA_PENDENTE: "W32B_CHEGADA_PENDENTE_CONFERIR",
};

/**
 * Principal ou "Mais mensagens". Vai para "Mais" quando não sai pela Meta (`metaEnabled = false`) ou
 * quando é a versão antiga de um par e a nova está ligada.
 */
export function placementOf(
  row: Pick<NotificationEventView, "eventKey" | "metaEnabled">,
  all: ReadonlyArray<Pick<NotificationEventView, "eventKey" | "metaEnabled">>,
): Placement {
  const newer = REPLACED_BY[row.eventKey];
  if (newer && all.some((r) => r.eventKey === newer && r.metaEnabled)) return { zone: "more", reason: "trocada" };
  if (!row.metaEnabled) return { zone: "more", reason: "desligada" };
  return { zone: "main" };
}

/** Recusado, pausado ou desativado; categoria trocada pela Meta; ou ligada sem modelo aprovado. */
export function needsAttention(row: Pick<NotificationEventView, "metaEnabled" | "categoryWarning" | "template">): boolean {
  const status: TemplateStatus = row.template.status;
  if (status === "REJECTED" || status === "PAUSED" || status === "DISABLED") return true;
  if (row.categoryWarning) return true;
  return row.metaEnabled && status !== "APPROVED";
}

/** Busca no nome na tela, no `label` da API, no código (W32), no modelo e no nome do grupo. */
export function matchesSearch(row: NotificationEventView, query: string): boolean {
  const q = normalizeText(query);
  if (!q) return true;
  const haystack = [
    eventName(row),
    row.label,
    eventCode(row.eventKey),
    row.eventKey,
    row.template.name,
    eventGroupTitle(eventGroupOf(row)),
  ]
    .map(normalizeText)
    .join("\n");
  return haystack.includes(q);
}

export function audienceLabel(audience: NotificationEventView["audience"]): string {
  return audience === "provider" ? "Para o freelancer" : "Para a empresa";
}

/** Soma de 7 dias de todas as mensagens: tentativas = saíram + recusadas (a conta que a tela mostra). */
export function sevenDayTotals(rows: ReadonlyArray<Pick<NotificationEventView, "last7Days">>) {
  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    sent += r.last7Days.sent;
    failed += r.last7Days.failed;
  }
  const attempts = sent + failed;
  return { sent, failed, attempts, pct: attempts > 0 ? Math.round((failed / attempts) * 100) : 0 };
}

/** Tentativas mínimas para a faixa de recusas aparecer (1 recusa em 1 tentativa não é alarme). */
export const REFUSAL_BANNER_MIN_ATTEMPTS = 10;
/** A faixa amarela aparece quando as recusas passam desta fração das tentativas. */
export const REFUSAL_BANNER_THRESHOLD = 0.3;

export function refusalBanner(rows: ReadonlyArray<Pick<NotificationEventView, "last7Days">>) {
  const totals = sevenDayTotals(rows);
  const show = totals.attempts >= REFUSAL_BANNER_MIN_ATTEMPTS && totals.failed / totals.attempts > REFUSAL_BANNER_THRESHOLD;
  return { show, ...totals };
}

/**
 * Todas as linhas chegaram como "Ainda não enviado": quase sempre é a Meta fora do ar na consulta
 * (uma conta ainda vazia também chega assim, por isso a tela só avisa e não trava nada).
 */
export function catalogLooksUnavailable(rows: ReadonlyArray<Pick<NotificationEventView, "template">>): boolean {
  return rows.length > 0 && rows.every((r) => r.template.status === "MISSING");
}

const REJECTION_TEXT: Record<string, string> = {
  INVALID_FORMAT: "formato inválido",
  ABUSIVE_CONTENT: "conteúdo considerado abusivo",
  INCORRECT_CATEGORY: "categoria incorreta",
  TAG_CONTENT_MISMATCH: "o conteúdo não bate com a categoria",
  SCAM: "suspeita de golpe",
};

/** "A Meta recusou: formato inválido (INVALID_FORMAT)." Códigos fora da lista aparecem como a Meta mandou. */
export function rejectionText(reason: string): string {
  const known = REJECTION_TEXT[reason];
  return known ? `A Meta recusou: ${known} (${reason}).` : `A Meta recusou: ${reason}.`;
}

const CATEGORY_NAME: Record<string, string> = { MARKETING: "Marketing", UTILITY: "Utilidade", AUTHENTICATION: "Autenticação" };

/** "A Meta passou este modelo para Marketing: cada mensagem custa mais." */
export function categoryChangedText(category: string | null): string {
  const name = category ? (CATEGORY_NAME[category] ?? category) : "outra categoria";
  return `A Meta passou este modelo para ${name}: cada mensagem custa mais.`;
}

/** "04/12 às 08h28" (horário de Brasília). */
export function formatSince(iso: string): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")} às ${get("hour")}h${get("minute")}`;
}

/** Por que a Meta está recusando, em palavras do dia a dia. Código fora da lista: o texto da Meta. */
export function metaFailureReason(error: { code: number | null; text: string } | null): string {
  switch (error?.code) {
    case 131042:
      return "por pagamento pendente na conta (erro 131042)";
    case 190:
      return "porque a chave de acesso da Meta venceu (erro 190)";
    case 131031:
      return "porque a conta foi bloqueada pela Meta (erro 131031)";
    case 131048:
      return "porque o número atingiu o limite de spam (erro 131048)";
    default:
      return error ? `(erro ${error.code ?? "desconhecido"}: ${error.text})` : "";
  }
}

/** O que fazer, por código. Só a Meta resolve; a tela não sugere caminho alternativo. */
export function metaFailureAction(code: number | null | undefined): string {
  switch (code) {
    case 131042:
      return "regularizar o pagamento na conta da Meta.";
    case 190:
      return "gerar uma chave de acesso nova na conta da Meta.";
    default:
      return "pedir ajuda a quem cuida da conta da Meta.";
  }
}
