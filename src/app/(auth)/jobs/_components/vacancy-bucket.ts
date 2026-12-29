import { serviceMs } from "@/lib/vacancy-clock";

/**
 * O mínimo que uma vaga precisa ter para ser classificada.
 *
 * Estrutural em vez de amarrado ao `VacancyItem` de Empresa: a mesma régua vale
 * para o Freela em Casa, e duplicar a classificação faria as duas divergirem na
 * primeira mudança de regra.
 */
export type ClassifiableVacancy = {
  status: string;
  startTime?: string | null;
  endTime?: string | null;
  /** Minutos que somados à parede de `startTime`/`endTime` dão o instante (Manaus 60). Ausente = 0. */
  tzShiftMinutes?: number;
  candidacyCount?: number;
  /** Só as `PENDING`, na linha da lista (cartão ddc518f7). Vale sem o `ops`; API anterior não manda. */
  pendingCandidacyCount?: number;
  job?: {
    status: string;
    hasContractorFeedback?: boolean;
    hasProviderFeedback?: boolean;
  } | null;
  /**
   * Bloco operacional (lote da reunião de 30/11, API `ADMIN_VACANCY_OPS_ENABLED`). Só quando vem
   * como objeto a etapa passa a olhar os fatos: candidatos PENDENTES (P3), avaliações também nas
   * abertas (P12) e a falta confirmada, que vai para "Concluída" (P13). Ausente/`null` = régua de hoje.
   */
  ops?: {
    /**
     * `shiftEndedAt` só vem depois do fim efetivo do turno (o turno que vira o dia acaba no dia
     * seguinte): é a mesma régua do selo "Turno acabou · falta a empresa confirmar".
     */
    presence?: { stage: string; shiftEndedAt?: string | null } | null;
    pendingCandidacyCount?: number;
    feedback?: { contractor: boolean; provider: boolean } | null;
  } | null;
};

/** Candidaturas pendentes pelo `ops` ou pela linha da lista; `null` = a API não diz. */
function pendentesDaVaga(v: Pick<ClassifiableVacancy, "ops" | "pendingCandidacyCount">): number | null {
  if (typeof v.ops?.pendingCandidacyCount === "number") return v.ops.pendingCandidacyCount;
  return v.pendingCandidacyCount ?? null;
}

/**
 * Vaga aberta cujas candidaturas deixaram todas de estar pendentes: quantas, em frase (senão `null`).
 * A API não separa a desistência da recusa, então a frase serve às duas.
 */
export function textoSemPendente(
  v: Pick<ClassifiableVacancy, "status" | "candidacyCount" | "ops" | "pendingCandidacyCount">,
): string | null {
  const n = v.candidacyCount ?? 0;
  if (v.status !== "OPEN" || n === 0 || pendentesDaVaga(v) !== 0) return null;
  return n === 1 ? "1 desistiu ou foi recusado" : `${n} desistiram ou foram recusados`;
}

/**
 * Em que etapa do funil a vaga está.
 *
 * Uma fonte só para a tabela e para o painel: são a MESMA lista desenhada de
 * dois jeitos, e dois vocabulários para o mesmo campo divergiriam na primeira
 * mudança de regra. Vive fora da página porque é a peça que decide em que
 * coluna cada vaga cai — a que mais merece teste isolado.
 */
export type VacancyBucket =
  /** Publicada, ainda sem ninguém se candidatando. */
  | "open"
  /** Tem candidato; falta o contratante escolher. */
  | "awaitingSelection"
  /** Freelancer escolhido; falta o contratante pagar. */
  | "awaitingPayment"
  /** Pago e agendado; freelancer confirmado para o turno. */
  | "confirmed"
  /** Freelancer fez check-in e ainda não fechou. */
  | "inProgress"
  /**
   * Serviço iniciado, o turno já acabou e falta a empresa (ou o suporte) confirmar a presença.
   * Só existe com o bloco operacional (lote de 01/12, item 1); sem ele a vaga fica em "inProgress".
   */
  | "awaitingAttendance"
  /**
   * Concluída (presença confirmada, serviço fechado) e falta a avaliação de um dos lados. A
   * avaliação é só informação: não decide se a vaga está concluída (pedido do Diego, 14/12/2026).
   */
  | "completedAwaitingReview"
  /** Concluída e avaliada dos dois lados (ou falta confirmada, P13): ciclo fechado. */
  | "completedReviewed"
  /** Passou do horário ainda aberta: expirou sem contratação. */
  | "lost"
  | "cancelled";

/** Estados da presença em que o turno acabou e a presença ainda não foi decidida. */
export const PRESENCA_SEM_DECISAO: ReadonlySet<string> = new Set(["SHIFT_ENDED_AWAITING_CONTRACTOR", "IN_SUPPORT_REVIEW"]);

/**
 * O turno acabou e ninguém decidiu a presença ainda (a empresa não respondeu, ou disse NÃO e o
 * caso está com o freelancer/suporte). O serviço continua `IN_PROGRESS` nos dois casos.
 */
function turnoAcabouFaltaConfirmar(presence: { stage: string; shiftEndedAt?: string | null } | null): boolean {
  if (!presence || !presence.shiftEndedAt) return false;
  return PRESENCA_SEM_DECISAO.has(presence.stage);
}

export function resolveVacancyBucket(
  v: ClassifiableVacancy,
  now: Date = new Date(),
): VacancyBucket {
  const status = v.status?.toUpperCase();
  const jobStatus = v.job?.status?.toUpperCase();

  if (status === "CANCELLED" || status === "CANCELLED_BY_CONTRACTOR") {
    return "cancelled";
  }

  const ops = v.ops ?? null;
  // P13: falta confirmada (estornada) não é "aguardando avaliação" — vai para "Concluída", com o
  // selo "Falta confirmada" do sub-estado.
  if (ops?.presence?.stage === "NO_SHOW_CONFIRMED") return "completedReviewed";

  if (jobStatus === "COMPLETED") {
    // P12: com o bloco, as avaliações vêm também na lista de abertas (vaga reaberta pelo suporte).
    const fb = ops?.feedback ?? null;
    const reviewedBoth = fb
      ? fb.contractor && fb.provider
      : Boolean(v.job?.hasContractorFeedback) && Boolean(v.job?.hasProviderFeedback);
    return reviewedBoth ? "completedReviewed" : "completedAwaitingReview";
  }

  if (jobStatus === "IN_PROGRESS") {
    // Item 1 do lote de 01/12: o "Em andamento" do fim de semana eram vagas com o turno acabado,
    // esperando a empresa responder "Compareceu?". Com o bloco, elas saem de "Em andamento" (só
    // a presença diz que o turno acabou; sem `ops`, a etapa é a de hoje).
    if (turnoAcabouFaltaConfirmar(ops?.presence ?? null)) return "awaitingAttendance";
    return "inProgress";
  }

  // Job cancelado (vaga fechou mas o serviço foi cancelado) não é "aguardando".
  if (jobStatus === "CANCELLED") {
    return "cancelled";
  }

  // CLOSED = o contratante já escolheu o freelancer. O job só nasce DEPOIS do
  // pagamento, então a mera existência do job é o que separa "falta pagar" de
  // "pago e confirmado" — não há campo de pagamento no VacancyItem.
  if (status === "CLOSED") {
    return jobStatus ? "confirmed" : "awaitingPayment";
  }

  // OPEN: só conta como ativa se ainda dentro do prazo; caso contrário a vaga
  // expirou sem candidato aceito (perdida).
  const ref = v.endTime || v.startTime;
  if (ref) {
    const ms = serviceMs(ref, v);
    if (!Number.isNaN(ms) && ms < now.getTime()) {
      return "lost";
    }
  }

  // Aberta e no prazo. Ter ou não candidato muda quem está devendo a ação:
  // sem candidato o problema é de alcance (divulgação, preço, cidade); com
  // candidato o problema é o contratante que não escolheu. São filas diferentes.
  // P3: com o bloco, só candidato PENDENTE conta (retirado, recusado e desvinculado não).
  const candidatos = pendentesDaVaga(v) ?? v.candidacyCount ?? 0;
  return candidatos > 0 ? "awaitingSelection" : "open";
}

/** As duas etapas de vaga concluída: com e sem as avaliações. */
export const ETAPAS_CONCLUIDAS: ReadonlySet<VacancyBucket> = new Set<VacancyBucket>([
  "completedAwaitingReview",
  "completedReviewed",
]);

/**
 * A vaga entra no chip escolhido? O chip "Concluídas" (`completedReviewed`) soma também as que
 * ainda esperam avaliação: concluída é presença confirmada e serviço fechado, e a avaliação não
 * decide isso (pedido do Diego, 14/12/2026). "Concluídas · falta avaliação" segue só a sua etapa.
 */
export function vagaNoFiltroDeEtapa(bucket: VacancyBucket, filtro: "all" | VacancyBucket): boolean {
  if (filtro === "all") return true;
  if (filtro === "completedReviewed") return ETAPAS_CONCLUIDAS.has(bucket);
  return bucket === filtro;
}
