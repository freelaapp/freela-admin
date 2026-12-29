import { apiErrorOf } from "../infrastructure/api-error";
import type {
  NotArrivedDecision,
  NotArrivedDecisionResult,
  SupportCaseItem,
  SupportCaseNotArrivedReview,
} from "../infrastructure/support-cases-api";
import type { VacancyOperations } from "../infrastructure/vacancy-ops-api";
import { dayHourLabel } from "./support-queue-presentation";

/**
 * Textos do caso "Não chegou · conferir a falta" da Fila do suporte (lote de 01/12, item 4; API
 * `2836cff7`, contrato no ledger-0112-api-a §A2). Puro (sem React).
 *
 * Com a chave da API ligada, o "Não chegou" da empresa não tira nada do freelancer na hora: abre
 * este caso, e o suporte decide "Falta confirmada" (tira 5 do score de reputação, uma vez só) ou
 * "Não foi falta". O caso também fecha sozinho como "não foi falta" quando a pessoa inicia depois
 * do aviso, quando a empresa a mantém na vaga ou quando a empresa responde que ela compareceu.
 */

/**
 * Quanto a falta sem aviso tira do score de reputação hoje (API `penalty-ladder-policy.ts`:
 * `NO_SHOW` = 5, sempre). Só para o texto antes de decidir; depois, vale o `pointsLost` da API.
 */
export const NO_SHOW_SCORE_LOSS = 5;

/** O mínimo e o máximo da nota da decisão (DTO da API). */
export const NOT_ARRIVED_NOTE_MIN = 10;
export const NOT_ARRIVED_NOTE_MAX = 500;

export type NotArrivedTone = "neutral" | "bad" | "ok" | "alert";
export interface NotArrivedFact {
  key: string;
  text: string;
  tone: NotArrivedTone;
}

function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] || "o freelancer";
}

const VIA: Record<string, string> = {
  WHATSAPP: "pelo WhatsApp",
  PAGE: "pelo link do aviso",
  SITE: "pelo site",
};

const CREATED_BY: Record<string, string> = {
  contractor_not_arrived: "o “Não chegou” da empresa",
  attendance_v2: "a resposta do fim do turno",
};

function originOf(createdBy: string): string {
  return CREATED_BY[createdBy] ?? "outro registro";
}

const INFRACTION_STATUS: Record<string, string> = {
  PENDING: "em vigor",
  CONTESTED: "contestada pelo freelancer",
  RESOLVED: "mantida pelo suporte",
  ANNULLED: "anulada",
};

/** "tirou 5 do score de reputação" (o número é o que a API registrou na falta). */
function lossText(points: number): string {
  return `tirou ${points} do score de reputação`;
}

/**
 * O efeito de uma falta que existe: "tirou 5 do score de reputação (em vigor)"; anulada, o score
 * voltou (a anulação devolve o que a falta tirou) — nunca "tirou" de uma falta anulada.
 */
function infractionEffect(fi: { status: string; pointsLost: number }): string {
  if (fi.status === "ANNULLED") return "foi anulada depois, e o score de reputação voltou";
  return `${lossText(fi.pointsLost)} (${INFRACTION_STATUS[fi.status] ?? fi.status})`;
}

/** O nome do titular perguntado (a falta, se confirmada, é dele). */
export function notArrivedPersonName(review: SupportCaseNotArrivedReview | null | undefined): string {
  return review?.freelancer.name?.trim() || "o freelancer";
}

/**
 * O que o suporte precisa para decidir, linha a linha:
 *  - quem e se ainda é a pessoa escolhida (o suplente entrou?);
 *  - quando e por onde a empresa disse "Não chegou" (ou o "Não está aqui" depois do início pela
 *    localização);
 *  - se o suplente foi chamado e o sinal de chegada do app: só quando o detalhe operacional da vaga
 *    veio (`operations`; a chave `ADMIN_VACANCY_OPS_ENABLED` da API) e, no sinal, só se ele é da
 *    mesma pessoa (o sinal é sempre do titular de agora);
 *  - o serviço (alguém tocou "Iniciar"?);
 *  - a falta que já existe neste serviço, se houver.
 */
export function notArrivedFacts(
  review: SupportCaseNotArrivedReview,
  operations: VacancyOperations | null | undefined,
  now: Date,
  shift?: number,
): NotArrivedFact[] {
  const name = notArrivedPersonName(review);
  const first = firstName(review.freelancer.name);
  const facts: NotArrivedFact[] = [];

  facts.push({
    key: "freelancer",
    text: review.freelancer.stillChosen
      ? `Freelancer: ${name} (ainda é a pessoa escolhida na vaga).`
      : `Freelancer: ${name}. Não é mais a pessoa escolhida: o suplente entrou ou a empresa trocou. A falta, se confirmada, é de ${first}.`,
    tone: "neutral",
  });

  const when = review.reportedAt ? ` ${dayHourLabel(new Date(review.reportedAt), now, shift)}` : "";
  const via = review.reportedVia ? VIA[review.reportedVia] : undefined;
  facts.push({
    key: "reported",
    text: review.afterAutoStart
      ? `“Não está aqui”${when}: o serviço tinha começado sozinho pela localização do celular de ${first}, e o início foi desfeito (pela empresa ou pelo suporte).`
      : `A empresa disse “Não chegou”${when}${via ? ` ${via}` : ""}.`,
    tone: "bad",
  });

  const check = operations?.arrivalCheck ?? null;
  if (operations && check?.answer === "NOT_ARRIVED") {
    const reserve: Record<string, string> = {
      CALLED: "Suplente: foi chamado logo depois do “Não chegou”.",
      NO_RESERVE: "Suplente: não havia suplente para chamar.",
      STARTED: "Suplente: não foi chamado (o serviço começou antes).",
    };
    facts.push({
      key: "reserve",
      text: check.outcome
        ? (reserve[check.outcome] ?? `Suplente: ${check.outcome}.`)
        : "Suplente: o sistema ainda vai decidir se chama (no próximo minuto).",
      tone: "neutral",
    });
  }

  // O sinal de chegada do detalhe é sempre do titular de AGORA: só serve se ainda é a mesma pessoa.
  const samePerson =
    review.freelancer.stillChosen &&
    operations?.principal?.candidacyId === review.freelancer.candidacyId;
  if (operations && samePerson && operations.arrivalSignal !== undefined) {
    const signal = operations.arrivalSignal?.text?.trim();
    facts.push({
      key: "signal",
      text: signal
        ? `Sinal de chegada do app de ${first}: ${signal}`
        : `Sinal de chegada do app de ${first}: nenhum.`,
      tone: operations.arrivalSignal?.status === "INSIDE" ? "ok" : "neutral",
    });
  }

  const startedAt = review.job.startedAt;
  facts.push({
    key: "job",
    text: startedAt
      ? `Serviço iniciado ${dayHourLabel(new Date(startedAt), now, shift)}${review.freelancer.stillChosen ? "" : " (por quem está na vaga agora)"}.`
      : review.job.status === "CANCELLED"
        ? "Serviço cancelado, sem ninguém tocar “Iniciar”."
        : review.job.status === "COMPLETED"
          ? "Serviço encerrado sem ninguém tocar “Iniciar”."
          : "Serviço: ninguém tocou “Iniciar”.",
    tone: startedAt ? "ok" : "neutral",
  });

  const fi = review.infraction;
  if (fi) {
    facts.push({
      key: "infraction",
      text: fi.fromThisReport
        ? `Falta deste “Não chegou” já registrada, que ${infractionEffect(fi)}.`
        : `${first} já tem uma falta deste serviço (origem: ${originOf(fi.createdBy)}), que ${infractionEffect(fi)}. A “Falta confirmada” não soma outra.`,
      tone: "alert",
    });
  }
  return facts;
}

/**
 * Até quando o caso fica sem subir: "Sobe na fila amanhã… se ninguém decidir". Só com a
 * conferência pendente e ainda sem escalar (o escalado é o selo vermelho, `escalatedLabel`).
 * Com o prazo já vencido e a subida ainda não marcada (a API confere a cada minuto, `reviewDue`
 * com `answered_at <= agora − prazo`), "em instantes", nunca a hora que já passou no futuro.
 */
export function notArrivedDueLabel(
  review: SupportCaseNotArrivedReview,
  now: Date,
  shift?: number,
): string | null {
  if (review.state !== "PENDING" || review.escalatedAt || !review.escalationDueAt) return null;
  const due = new Date(review.escalationDueAt);
  if (!Number.isNaN(due.getTime()) && due.getTime() <= now.getTime()) {
    return `Sobe na fila em instantes se ninguém decidir: o prazo de ${review.escalationHours} h depois do “Não chegou” já passou (prazo em Configurações; o sistema confere a cada minuto). A falta nunca é registrada sozinha.`;
  }
  return `Sobe na fila ${dayHourLabel(due, now, shift)} se ninguém decidir: ${review.escalationHours} h depois do “Não chegou” (prazo em Configurações). A falta nunca é registrada sozinha.`;
}

const AUTO_CLOSE: Record<string, string> = {
  STARTED: "Não foi falta: a pessoa iniciou o serviço depois do aviso da empresa.",
  KEPT: "Não foi falta: a empresa manteve a pessoa na vaga.",
  ATTENDED_AT_END: "Não foi falta: a empresa respondeu que a pessoa compareceu.",
};

/**
 * Como terminou a conferência (caso fechado, ou decidido e ainda sem fechar): quem decidiu, quando,
 * o motivo do fechamento sozinho e o que foi registrado. `null` = ainda a conferir.
 */
export function notArrivedOutcomeText(
  review: SupportCaseNotArrivedReview,
  now: Date,
  shift?: number,
): string | null {
  if (review.state === "PENDING") return null;
  const first = firstName(review.freelancer.name);
  const when = review.decidedAt ? ` ${dayHourLabel(new Date(review.decidedAt), now, shift)}` : "";
  if (review.closedBy && review.closedBy !== "SUPPORT") {
    const why = AUTO_CLOSE[review.closedBy] ?? "Não foi falta.";
    return `${why} Fechado sozinho${when}.`;
  }
  const who = review.decidedBy?.name?.trim() || "alguém do suporte";
  const note = review.note?.trim() ? ` Nota: ${review.note.trim()}` : "";
  if (review.state === "DISMISSED") {
    return `Não foi falta, decidido por ${who}${when}. Nada foi registrado contra ${first}.${note}`;
  }
  const fi = review.infraction;
  let effect: string;
  if (!review.noShowAppliedAt) {
    effect = "O registro da falta ainda está saindo (o sistema refaz sozinho em até 3 min).";
  } else if (fi?.fromThisReport) {
    effect = `A falta de ${first} ${infractionEffect(fi)}.`;
  } else if (fi) {
    effect = `Nada a mais: ${first} já tinha uma falta deste serviço (origem: ${originOf(fi.createdBy)}).`;
  } else {
    effect = `Nada foi registrado: o cadastro de ${first} não tem o identificador usado nas faltas.`;
  }
  return `Falta confirmada por ${who}${when}. ${effect}${note}`;
}

/** O que cada botão faz, para a confirmação antes de enviar. */
export function notArrivedDecisionCopy(
  decision: NotArrivedDecision,
  review: SupportCaseNotArrivedReview | null | undefined,
): { title: string; consequences: string[]; confirmLabel: string } {
  const first = firstName(review?.freelancer.name);
  if (decision === "NOT_A_NO_SHOW") {
    return {
      title: `Registrar “Não foi falta” para ${first}?`,
      consequences: [
        `Nada é registrado contra ${first} e o score de reputação não muda.`,
        `${first} recebe o aviso “Não ficou falta”.`,
        "A empresa não recebe aviso.",
        "O caso fecha com a sua nota, o seu nome e a hora.",
      ],
      confirmLabel: "Confirmar: não foi falta",
    };
  }
  const fi = review?.infraction ?? null;
  const consequences = [
    `Registra a falta sem aviso de ${first} neste serviço: tira ${NO_SHOW_SCORE_LOSS} do score de reputação, uma vez só (o valor de hoje para a falta sem aviso; clicar de novo não tira outra vez).`,
    fi && !fi.fromThisReport
      ? `Nada a mais: ${first} já tem uma falta deste serviço (origem: ${originOf(fi.createdBy)}).`
      : `Se ${first} já tiver outra falta deste serviço, nada a mais é registrado.`,
  ];
  if (review && !review.freelancer.stillChosen) {
    consequences.push(`A falta é de ${first}, a pessoa perguntada, mesmo com outra pessoa na vaga agora.`);
  }
  consequences.push(
    `${first} recebe o aviso de que o suporte confirmou a falta e pode contestar pelo app.`,
    "A suspensão, se houver, aparece em Ocorrências.",
    "A empresa não recebe aviso. O caso fecha com a sua nota, o seu nome e a hora.",
  );
  return { title: `Confirmar a falta de ${first}?`, consequences, confirmLabel: "Confirmar a falta" };
}

/** A nota pronta para enviar (sem espaços nas pontas) e se ela vale (10 a 500 caracteres). */
export function notArrivedNote(raw: string): { note: string; valid: boolean } {
  const note = raw.trim();
  return { note, valid: note.length >= NOT_ARRIVED_NOTE_MIN && note.length <= NOT_ARRIVED_NOTE_MAX };
}

/**
 * O resultado da decisão, para o aviso na tela (`data.decision` da API). Nunca diz que a falta saiu
 * quando ela não saiu.
 */
export function notArrivedDecisionResultText(
  result: NotArrivedDecisionResult | null | undefined,
  review: SupportCaseNotArrivedReview | null | undefined,
): { text: string; kind: "success" | "info" } {
  const first = firstName(review?.freelancer.name);
  if (!result) return { text: "Decisão registrada.", kind: "success" };
  const again = result.outcome === "ALREADY_DECIDED";
  if (result.review === "DISMISSED") {
    return again
      ? { text: "Já estava registrado: não foi falta. Nada mudou.", kind: "info" }
      : { text: `Registrado: não foi falta. ${first} recebe o aviso “Não ficou falta”.`, kind: "success" };
  }
  const head = again ? "Já estava decidido: falta confirmada." : "Falta confirmada.";
  const points = review?.infraction?.fromThisReport ? review.infraction.pointsLost : NO_SHOW_SCORE_LOSS;
  switch (result.infraction) {
    case "CREATED":
      return { text: `${head} A falta ${lossText(points)} de ${first}, uma vez só.`, kind: "success" };
    case "LINKED":
      return { text: `${head} A falta deste “Não chegou” já estava registrada: nada a mais.`, kind: "success" };
    case "OTHER_ORIGIN":
      return {
        text: `${head} Nada a mais: ${first} já tinha uma falta deste serviço por outro motivo.`,
        kind: "info",
      };
    case "NO_PROVIDER":
      return {
        text: `${head} Mas nada foi registrado: o cadastro de ${first} não tem o identificador usado nas faltas. Avise o time técnico.`,
        kind: "info",
      };
    default:
      return again
        ? { text: `${head} Nada a mais.`, kind: "info" }
        : {
            text: `${head} O registro da falta sai em até 3 min (o sistema refaz sozinho).`,
            kind: "info",
          };
  }
}

/**
 * Cópia exata de `NOT_ARRIVED_REVIEW_BOTH_SIDES_NOTE` da API (`arrival-check-policy.ts`): é por este
 * texto que se reconhece o caso fechado. Mudou lá, muda aqui. A API no ar (662cf36b1)
 * ainda não grava a nota: o caso fechado só é reconhecido depois do deploy da API que a grava.
 */
const BOTH_SIDES_NOTE = "Falta confirmada: a empresa e o freelancer disseram que ele não foi";

/**
 * "Não chegou" de vaga com a falta já confirmada (cartão ddc518f7).
 *  - `closed`: a API fechou o caso porque a empresa e o freelancer disseram que ele não foi (chave
 *    ligada): a conferência segue `PENDING`, sem botões.
 *  - `open`: o caso continua aberto e a falta da resposta do fim do turno já existe (chave
 *    desligada, ou o sistema ainda não passou): só sai da fila com a decisão.
 */
export function absenceAlreadyConfirmed(
  item: Pick<SupportCaseItem, "reason" | "status" | "closeNote" | "notArrivedReview">,
): "open" | "closed" | null {
  if (item.reason !== "NOT_ARRIVED_REVIEW") return null;
  const review = item.notArrivedReview ?? null;
  if (item.status !== "OPEN" && item.status !== "IN_PROGRESS") {
    if (review && review.state !== "PENDING") return null;
    return item.closeNote?.startsWith(BOTH_SIDES_NOTE) ? "closed" : null;
  }
  const fi = review?.infraction;
  return review?.state === "PENDING" &&
    fi &&
    !fi.fromThisReport &&
    fi.createdBy === "attendance_v2" &&
    fi.status !== "ANNULLED"
    ? "open"
    : null;
}

export function alreadyConfirmedText(
  kind: "open" | "closed",
  review: SupportCaseNotArrivedReview | null | undefined,
): string {
  if (kind === "open") {
    return "Falta já confirmada pela resposta do fim do turno. Para tirar o caso da fila, toque em “Falta confirmada”: não soma outra falta.";
  }
  // Sem o nome, "a pessoa": o "o freelancer" de `firstName` repetiria o papel na mesma frase.
  const name = review?.freelancer.name?.trim();
  const who = name ? firstName(name) : "a pessoa";
  return `A empresa e o freelancer disseram que ${who} não foi. Não há o que decidir. A falta aparece em Ocorrências.`;
}

const CLOSED_BY_SYSTEM: Record<string, string> = {
  STARTED: "a pessoa iniciou o serviço depois do aviso",
  KEPT: "a empresa manteve a pessoa na vaga",
  ATTENDED_AT_END: "a empresa respondeu que a pessoa compareceu",
};

/**
 * Os erros da decisão em português, pelo código (a mensagem da API não é usada: o 400 de validação
 * vem em inglês). `stop` = não adianta tentar de novo (o caso mudou): o botão sai e a fila recarrega.
 * `field` = o erro é da nota.
 */
export function notArrivedDecisionError(err: unknown): {
  text: string;
  stop: boolean;
  field: "note" | null;
} {
  const e = apiErrorOf(err);
  if (e.code === "NOT_ARRIVED_REVIEW_NOTE_REQUIRED" || e.status === 400) {
    return {
      text: `Conte o que você conferiu: de ${NOT_ARRIVED_NOTE_MIN} a ${NOT_ARRIVED_NOTE_MAX} caracteres.`,
      stop: false,
      field: "note",
    };
  }
  switch (e.code) {
    case "NOT_ARRIVED_REVIEW_CLOSED": {
      // Fechado porque os dois lados disseram que não foi: a API manda só a mensagem, sem `source`.
      if (e.message?.startsWith(BOTH_SIDES_NOTE)) {
        return {
          text: "Falta já confirmada: a empresa e o freelancer disseram que a pessoa não foi. O caso já foi fechado; nada a fazer.",
          stop: true,
          field: null,
        };
      }
      const source = typeof e.extra.source === "string" ? CLOSED_BY_SYSTEM[e.extra.source] : undefined;
      return {
        text: source
          ? `O sistema já fechou este caso: ${source}. Não foi falta; nada a fazer.`
          : "O sistema já fechou este caso como “Não foi falta”. Nada a fazer.",
        stop: true,
        field: null,
      };
    }
    case "NOT_ARRIVED_REVIEW_DECIDED":
      return {
        text:
          e.extra.review === "CONFIRMED"
            ? "Outra pessoa do suporte já decidiu este caso: “Falta confirmada”. A sua decisão não foi gravada."
            : e.extra.review === "DISMISSED"
              ? "Outra pessoa do suporte já decidiu este caso: “Não foi falta”. A sua decisão não foi gravada."
              : "Outra pessoa do suporte já decidiu este caso. A sua decisão não foi gravada.",
        stop: true,
        field: null,
      };
    case "NOT_ARRIVED_REVIEW_NOT_FOUND":
      return {
        text: "Não achamos o “Não chegou” deste caso. Nada foi registrado. Feche e toque em Atualizar.",
        stop: true,
        field: null,
      };
    case "NOT_ARRIVED_REVIEW_WRONG_CASE":
      return {
        text: "Este caso não é de conferir um “Não chegou”. Nada foi registrado.",
        stop: true,
        field: null,
      };
    case "SUPPORT_CASE_NOT_FOUND":
      return {
        text: "Este caso não existe mais. Nada foi registrado. Feche e toque em Atualizar.",
        stop: true,
        field: null,
      };
    case "FEATURE_DISABLED":
      return {
        text: "A fila do suporte foi desligada agora. Nada foi registrado.",
        stop: true,
        field: null,
      };
    case "NOT_ARRIVED_REVIEW_UNAVAILABLE":
      return {
        text: "A decisão da falta não está disponível agora. Nada foi registrado. Tente de novo em instantes.",
        stop: false,
        field: null,
      };
  }
  if (e.status === 403) {
    return {
      text: "Você não tem permissão para decidir casos da Fila do suporte (permissão de Vagas).",
      stop: true,
      field: null,
    };
  }
  return {
    text: "Não foi possível registrar a decisão. A nota continua aqui. Tente de novo.",
    stop: false,
    field: null,
  };
}

/** "Ligar para Ana": o telefone do titular perguntado (o trocado não está mais na lista da vaga). */
export function notArrivedCallTarget(
  item: Pick<SupportCaseItem, "notArrivedReview">,
): { label: string; phone: string } | null {
  const review = item.notArrivedReview;
  const phone = review?.freelancer.phone?.trim();
  if (!review || !phone) return null;
  return { label: `Ligar para ${firstName(review.freelancer.name)}`, phone };
}
