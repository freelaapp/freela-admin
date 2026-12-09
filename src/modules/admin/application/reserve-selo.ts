import type { VacancyReserveItem } from "../infrastructure/admin-api";

/** Quem escolheu a linha da lista de suplentes (o selo de sempre, sem os campos da F2). */
export const ESCOLHIDA_POR: Record<string, string> = {
  CONTRACTOR: "Escolhido pela empresa",
  ADMIN: "Escolhido pelo suporte",
  SYSTEM: "Escolhido pelo sistema",
};

/** F2: a linha é só uma sugestão do sistema, ainda sem o OK da empresa. */
export const SUGESTAO_SEM_OK = "Sugestão do sistema, sem OK";

/** F2: base da aprovação → selo curto da linha (só quando a API manda `approval`). */
export const SELO_APROVACAO: Record<string, string> = {
  COMPANY_APPROVED: "Aprovado pela empresa",
  AUTO_RULE: "Regra automática da empresa",
  // Sem trilha da API, "Suporte" (o texto da F1): a linha pode ter sido posta sem a autorização
  // da empresa, então não dizemos "em nome da empresa" aqui.
  SUPPORT: "Suporte",
};

/**
 * Selo da linha de um suplente. Sem os campos da F2 (chave da API desligada) vale o de sempre
 * (`ESCOLHIDA_POR`). Com eles: sugestão sem OK, ou quem aprovou (o texto da trilha da API, se
 * houver; senão o da base).
 */
export function seloDaLinha(
  r: VacancyReserveItem,
  comChave: boolean,
  trilha: Map<string, string>,
): string {
  if (r.status === "OFFERED") return "Chamado agora";
  const padrao = ESCOLHIDA_POR[r.designatedBy] ?? "Escolhido pela empresa";
  if (r.approval) {
    if (r.approval.status === "PROPOSED") return SUGESTAO_SEM_OK;
    // O texto da API (`approvalLabel`, §10.3) tem prioridade; o mapa local é só o reserva.
    return (
      trilha.get(r.reserveId) ??
      (r.approval.basis ? SELO_APROVACAO[r.approval.basis] : undefined) ??
      padrao
    );
  }
  if (comChave && r.designatedBy === "SYSTEM") return SUGESTAO_SEM_OK;
  return padrao;
}

/** Mapa reserveId → texto da trilha de aprovação (do histórico de linhas da lista). */
export function trilhaDeAprovacao(
  linhas: Array<{ reserveId: string; approvalLabel?: string | null }> | undefined,
): Map<string, string> {
  return new Map(
    (linhas ?? [])
      .filter((c) => c.approvalLabel)
      .map((c) => [c.reserveId, c.approvalLabel as string]),
  );
}
