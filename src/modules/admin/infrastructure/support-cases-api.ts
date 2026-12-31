import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Fila do suporte (fluxo de vagas v2, fatia C2; textos do designer, lote 2 §5.3). Rotas de
 * `/v1/bars-restaurants/admin/support-cases`, com a permissão de Vagas (`JOBS`).
 *
 * Com a chave da API desligada (`SUPPORT_QUEUE_ENABLED`), toda rota responde 404
 * `FEATURE_DISABLED`: a página mostra "A fila do suporte ainda não está ligada".
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

export type SupportCaseFilter = "open" | "mine" | "closed_today";
export type SupportCaseReason =
  | "NO_ONE_AVAILABLE"
  | "ALL_FAILED"
  | "QUEUE_EMPTY"
  | "DAILY_CUTOFF"
  | "NO_SHOW"
  /** Pré-seleção curada (05/11): a janela fechou sem candidato. */
  | "NO_CANDIDATES"
  /** F2 (risco trabalhista): a empresa não respondeu ao pedido de OK do suplente sugerido. */
  | "RESERVE_APPROVAL"
  /**
   * Lote da reunião de 30/11 (presença R5/R6; API `ATTENDANCE_DISPUTE_CASE_ENABLED`): a empresa
   * disse que o freelancer não foi (ou não está no local). Decide-se em Verificação de serviços; o
   * caso fecha sozinho depois da decisão (a API recusa o "Fechar caso" à mão).
   */
  | "ATTENDANCE_DISPUTE"
  /**
   * Lote de 01/12, item 4 (API `NOT_ARRIVED_PENALTY_AFTER_REVIEW_ENABLED`): a empresa disse "Não
   * chegou" e a falta só é registrada depois que o suporte confere. Decide-se no próprio caso
   * ("Falta confirmada" ou "Não foi falta"); a API recusa o "Fechar caso" comum.
   */
  | "NOT_ARRIVED_REVIEW"
  /**
   * 06/12 (API, migração 20261206120000): o serviço nunca foi iniciado e a empresa não respondeu ao
   * "Compareceu?"; o pagamento está retido. Decide-se em Verificação de serviços, como a
   * contestação; o caso fecha sozinho depois da decisão (a API recusa o "Fechar caso" à mão).
   */
  | "NOT_STARTED"
  /**
   * Decisão D1 (API `PROVIDER_START_PAYS_ONLY_WITH_PROOF`, migração 20261208120600): o freelancer
   * tocou em "Iniciar serviço", mas a localização não confirmou a chegada e a empresa não respondeu
   * ao "Compareceu?" até o fim + 100; o pagamento está retido. Irmão do `NOT_STARTED`: decide-se em
   * Verificação de serviços e o caso fecha sozinho depois da decisão.
   */
  | "START_UNPROVEN"
  /**
   * Pedido do Diego (17/12/2026; API `PRESTART_NO_REPLY_TO_SUPPORT_ENABLED`, migração
   * 20261217230000): a confirmação do dia venceu sem resposta e ninguém saiu da vaga sozinho. O
   * suporte liga para o freelancer e decide: "Manter o freelancer" (ele vai) ou chamar um suplente
   * em "Ações da vaga". Fecha sozinho quando ele confirma ou outra pessoa entra no lugar.
   */
  | "PRESTART_NO_REPLY";
export type SupportCaseRisk =
  | "NO_PRINCIPAL"
  | "PRINCIPAL_UNCONFIRMED"
  | "FIRST_ACCEPT_NO_RESERVE"
  | "NO_RESERVE";
export type SupportCaseStatus =
  "OPEN" | "IN_PROGRESS" | "SAVED" | "NOT_SAVED" | "CANCELLED";
export type SupportContactKind = "CONTRACTOR" | "PROVIDER" | "OTHER";
export type SupportContactChannel = "CALL" | "WHATSAPP";
export type SupportContactResult =
  "WILL_GO" | "WONT_GO" | "NO_ANSWER" | "THINKING" | "OTHER";
export type SupportCaseCloseOutcome =
  "SAVED" | "NOT_SAVED" | "CONTRACTOR_CANCELLED" | "SYSTEM_RESOLVED";

/** Estado da conferência do "Não chegou": a conferir, falta confirmada ou não foi falta. */
export type NotArrivedReviewState = "PENDING" | "CONFIRMED" | "DISMISSED";
/**
 * Quem fechou a conferência: o suporte (`SUPPORT`) ou o sistema, sozinho — a pessoa iniciou o
 * serviço depois do aviso (`STARTED`), a empresa manteve a pessoa (`KEPT`) ou a empresa respondeu
 * "Compareceu? SIM" no fim (`ATTENDED_AT_END`).
 */
export type NotArrivedReviewSource = "SUPPORT" | "STARTED" | "KEPT" | "ATTENDED_AT_END";

/**
 * O "Não chegou" a conferir (API `2836cff7`, ledger-0112-api-a §A2 "Contrato para o Admin" item 3),
 * só nos casos `NOT_ARRIVED_REVIEW`. Datas em ISO.
 */
export interface SupportCaseNotArrivedReview {
  checkId: string;
  jobId: string;
  state: NotArrivedReviewState;
  /** `state === "PENDING"`: os botões "Falta confirmada" e "Não foi falta" valem. */
  canDecide: boolean;
  /** `null` = ainda a conferir. */
  closedBy: NotArrivedReviewSource | null;
  /** Quando a empresa disse "Não chegou" (o prazo da escalada conta daqui). */
  reportedAt: string | null;
  /** Por onde: `WHATSAPP` (botão), `PAGE` (link do aviso ou do e-mail), `SITE` (site ou "Não está aqui"). */
  reportedVia: "WHATSAPP" | "PAGE" | "SITE" | (string & {}) | null;
  /** Veio do "Não está aqui" depois do início automático pela localização (o início foi desfeito). */
  afterAutoStart: boolean;
  /** A pessoa perguntada (a falta, se confirmada, é dela). */
  freelancer: {
    candidacyId: string;
    name: string | null;
    phone: string | null;
    /** `false` = o suplente entrou ou a empresa trocou. */
    stillChosen: boolean;
  };
  /** O serviço: `status` (SCHEDULED, IN_PROGRESS, COMPLETED…) e quando alguém tocou "Iniciar". */
  job: { status: string; startedAt: string | null };
  decidedAt: string | null;
  decidedBy: { adminId: string; name: string | null } | null;
  note: string | null;
  /** "Falta confirmada": quando a tentativa de registrar a falta terminou. */
  noShowAppliedAt: string | null;
  /** Sem decisão no prazo: quando o caso subiu na fila e o suporte foi avisado. */
  escalatedAt: string | null;
  /** Quando o caso sobe sem decisão (`reportedAt` + `escalationHours`); null = decidido ou já subiu. */
  escalationDueAt: string | null;
  /** O prazo em vigor, em horas (parâmetro `arrival.not_arrived_review_hours`, padrão 24). */
  escalationHours: number;
  /**
   * A falta da pessoa NESTE serviço, de qualquer origem. `fromThisReport` = é a deste "Não chegou";
   * senão é de outra origem e a "Falta confirmada" não soma outra.
   */
  infraction: {
    id: string;
    type: string;
    status: string;
    createdBy: string;
    pointsLost: number;
    fromThisReport: boolean;
  } | null;
}

export type NotArrivedDecision = "NO_SHOW_CONFIRMED" | "NOT_A_NO_SHOW";

/** O que a decisão fez (`data.decision` da resposta). */
export interface NotArrivedDecisionResult {
  outcome: "DECIDED" | "ALREADY_DECIDED";
  review: "CONFIRMED" | "DISMISSED";
  /**
   * `CREATED` = a falta saiu agora; `LINKED` = já tinha saído; `OTHER_ORIGIN` = já havia falta deste
   * serviço por outro motivo (nada a mais); `NO_PROVIDER` = cadastro sem pessoa global (nada
   * registrado); `null` = "Não foi falta", ou a tentativa caiu e o sistema refaz em ~2 min.
   */
  infraction: "CREATED" | "LINKED" | "OTHER_ORIGIN" | "NO_PROVIDER" | null;
}

/**
 * A confirmação do dia sem resposta no cartão (só nos casos `PRESTART_NO_REPLY`). Datas em ISO.
 */
export interface SupportCasePrestartNoReply {
  /** O titular quando o caso abriu (quem não respondeu). `null` = a candidatura sumiu. */
  freelancer: {
    candidacyId: string;
    name: string | null;
    phone: string | null;
    /** `false` = saiu da vaga (disse "Não vou", a empresa trocou ou o suplente entrou). */
    stillChosen: boolean;
  } | null;
  /** O prazo da confirmação que venceu sem resposta. */
  deadlineAt: string | null;
  /** A pergunta agora: `NO_RESPONSE`, `CONFIRMED` (confirmou depois), `DECLINED` ("Não vou")… */
  checkStatus: string | null;
  /** Quando respondeu depois do prazo (ou foi confirmado pelo suporte/empresa); null = ainda não. */
  answeredAt: string | null;
  /**
   * A decisão da empresa pela tela da vaga: `KEEP`, `CALL_RESERVE`, `RELEASE`; null = ainda não
   * decidiu. Com decisão, nada de "Manter" (seria passar por cima dela) e o caso fecha sozinho.
   * Ausente = API anterior.
   */
  contractorDecision?: string | null;
  /**
   * Fluxo da vaga (contrato 04, só com `PRESTART_NO_REPLY_ALERT_ENABLED` na API): quem já foi
   * chamado no lugar. `null` = não há suplente. Ausente = o texto de antes.
   */
  call?: SupportCaseReserveCall | null;
}

/** A última chamada de suplentes no lugar de quem não respondeu. */
export interface SupportCaseReserveCall {
  /** `OPEN` = esperando resposta; `FILLED`, `EXHAUSTED` ou `CANCELLED` = acabou. */
  status: string;
  /** Os nomes: quem ainda pode responder ou, se ninguém pode mais, todos os chamados. */
  offeredTo: string[];
  /** Até quando dá para aceitar (com dois chamados, o maior prazo); `null` = acabou. */
  expiresAt: string | null;
}

/** O resumo do pedido de OK no cartão (só nos casos `RESERVE_APPROVAL`, e só com a chave da API). */
export interface SupportCaseReserveApproval {
  requestId: string;
  version: number;
  /** `SUGGESTION` | `CALL_OPENED` | `OFFER_MISSED`. */
  trigger: string;
  /** O motivo da chamada que espera o OK (nulo na sugestão). */
  callReason: string | null;
  /** Quem saiu (ou quem não aceitou o convite). */
  subjectFirstName: string | null;
  /** Quando saiu (nulo na sugestão). */
  subjectLeftAt: string | null;
  suggested: {
    name: string | null;
    averageRating: number | null;
    distanceInKm: number | null;
  };
  deadlineAt: string;
  expiredAt: string | null;
}

export interface SupportCaseItem {
  id: string;
  vacancyId: string;
  reason: SupportCaseReason;
  risk: SupportCaseRisk | null;
  status: SupportCaseStatus;
  /** Hora de parede da cidade da vaga (-03:00). */
  startTime: string;
  /** Minutos que somados à parede dão o instante (Manaus 60). Ausente = Brasília (0). */
  tzShiftMinutes?: number;
  openedAt: string;
  /** Quando saiu o alerta ao time (e o aviso à empresa, nos motivos em que ela é avisada). */
  notifiedAt: string | null;
  /** Relógio do caso: até quando dar notícia à empresa (só quando ela foi avisada). */
  newsDueAt: string | null;
  assignedTo: { adminId: string; name: string | null } | null;
  assignedAt: string | null;
  closedAt: string | null;
  /** SUPPORT_FOUND | SYSTEM_RESOLVED | NO_ONE_FOUND | CONTRACTOR_CANCELLED | VACANCY_CANCELLED | VACANCY_STARTED */
  closeReason: string | null;
  closeNote: string | null;
  closedBy: {
    kind: "ADMIN" | "SYSTEM";
    adminId: string | null;
    name: string | null;
  } | null;
  vacancy: {
    title: string;
    companyName: string | null;
    neighborhood: string | null;
    city: string | null;
    /** "sáb 07/11", "18h" e "23h": os formatos das mensagens. */
    dayLabel: string;
    startLabel: string;
    endLabel: string;
  };
  contractor: { contactName: string | null; phone: string | null };
  contactsCount: number;
  /**
   * Vagas em lote, fatia 6: só nos casos `DAILY_CUTOFF` de vaga de lote, e só com a chave da API
   * ligada. Ausente = o caso aparece como sempre.
   */
  lot?: { id: string; casesInLot: number; leadCaseId: string; caseIds: string[] };
  /**
   * F2: só nos casos `RESERVE_APPROVAL`, com a chave da API ligada. `null` = a vaga já não tem
   * pedido vivo. Ausente = o cartão é o de sempre.
   */
  reserveApproval?: SupportCaseReserveApproval | null;
  /**
   * Presença R6 (lote da reunião de 30/11), só com `ATTENDANCE_DISPUTE_CASE_ENABLED` na API: quando
   * o prazo do freelancer para responder venceu e o caso subiu na fila. Ausente = chave desligada.
   */
  escalatedAt?: string | null;
  /** Idem: o serviço da vaga, para abrir a Verificação de serviços (`?job=`). */
  jobId?: string | null;
  /**
   * Item 4 (01/12): só nos casos `NOT_ARRIVED_REVIEW`. `null` = a API não achou o "Não chegou" da
   * vaga. Ausente nos outros motivos (o cartão fica como era).
   */
  notArrivedReview?: SupportCaseNotArrivedReview | null;
  /**
   * 17/12: só nos casos `PRESTART_NO_REPLY`. `null` = a API não achou a confirmação. Ausente nos
   * outros motivos.
   */
  prestartNoReply?: SupportCasePrestartNoReply | null;
}

export interface SupportCaseContact {
  id: string;
  kind: SupportContactKind;
  candidacyId: string | null;
  name: string | null;
  channel: SupportContactChannel;
  result: SupportContactResult;
  note: string | null;
  contactedAt: string;
  recordedBy: { adminId: string; name: string | null };
}

export interface SupportCasePerson {
  candidacyId: string;
  name: string | null;
  phone: string | null;
  role: "PRINCIPAL" | "RESERVE";
  position: number | null;
  confirmed: boolean;
}

export interface SupportCaseDetail extends SupportCaseItem {
  contacts: SupportCaseContact[];
  people: SupportCasePerson[];
  /** O que o freelancer recebe ("137,28"), para a mensagem E. */
  payLabel: string | null;
  /** Link da vaga para o freelancer (mensagem E). */
  vacancyUrl: string;
}

export interface SupportCaseList {
  items: SupportCaseItem[];
  counts: { open: number; mine: number; closedToday: number };
  supportHours: {
    open: boolean;
    /** "seg a sáb, 8h às 18h" (da configuração da API). */
    label: string;
    nextOpeningAt: string | null;
    /** "seg 09/11 às 8h". */
    nextOpeningLabel: string | null;
  };
  /** "16h30" (da configuração). */
  cutoffLabel: string;
  firstNewsMinutes: number;
}

export async function listSupportCases(
  filter: SupportCaseFilter,
): Promise<SupportCaseList> {
  const res = await adminApi.get("/support-cases", {
    params: { status: filter },
  });
  return res.data.data;
}

export async function getSupportCase(id: string): Promise<SupportCaseDetail> {
  const res = await adminApi.get(`/support-cases/${id}`);
  return res.data.data;
}

export async function assumeSupportCase(
  id: string,
): Promise<SupportCaseDetail> {
  const res = await adminApi.post(`/support-cases/${id}/assume`);
  return res.data.data;
}

export async function recordSupportContact(
  id: string,
  body: {
    kind: SupportContactKind;
    candidacyId?: string;
    name?: string;
    channel: SupportContactChannel;
    result: SupportContactResult;
    note?: string;
  },
): Promise<SupportCaseDetail> {
  const res = await adminApi.post(`/support-cases/${id}/contacts`, body);
  return res.data.data;
}

export async function closeSupportCase(
  id: string,
  body: { outcome: SupportCaseCloseOutcome; note?: string },
): Promise<SupportCaseDetail> {
  const res = await adminApi.post(`/support-cases/${id}/close`, body);
  return res.data.data;
}

/**
 * Item 4 (01/12): "Falta confirmada" ou "Não foi falta" num caso `NOT_ARRIVED_REVIEW`
 * (`POST /support-cases/:id/not-arrived-decision`, permissão JOBS como as outras ações da Fila).
 * Nota obrigatória, 10 a 500 caracteres. A resposta é o caso (como o `GET /:id`) com `decision`.
 */
export async function decideNotArrivedReview(
  id: string,
  body: { decision: NotArrivedDecision; note: string },
): Promise<SupportCaseDetail & { decision?: NotArrivedDecisionResult }> {
  const res = await adminApi.post(`/support-cases/${id}/not-arrived-decision`, body);
  return res.data.data;
}
