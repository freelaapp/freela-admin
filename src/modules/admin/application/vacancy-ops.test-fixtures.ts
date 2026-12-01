import type { PresenceStage, StartedBy, VacancyOps } from "../infrastructure/vacancy-ops-api";

/** Bloco operacional vazio (vaga sem nada a dizer), com os campos trocados por `over`. */
export function opsCom(over: Partial<VacancyOps> = {}): VacancyOps {
  return {
    presence: null,
    arrivalCheck: null,
    attendance: null,
    openSupportCases: [],
    openContestation: false,
    payout: null,
    feedback: null,
    pendingCandidacyCount: 0,
    providerConfirmedAt: null,
    ...over,
  };
}

/** Só a presença, com o texto do time. */
export function presencaCom(
  stage: PresenceStage,
  label: string,
  extra: { startedBy?: StartedBy | null; startedAt?: string | null; shiftEndedAt?: string | null } = {},
): VacancyOps["presence"] {
  return {
    stage,
    label,
    shortLabel: label,
    startedBy: extra.startedBy ?? null,
    startedAt: extra.startedAt ?? null,
    shiftEndedAt: extra.shiftEndedAt ?? null,
  };
}
