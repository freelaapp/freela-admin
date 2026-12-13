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

/** "12/12 às 14:32", no horário de Brasília. Nulo se a data não for lida. */
function diaEHora(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parte = (o: Intl.DateTimeFormatOptions) =>
    d.toLocaleString("pt-BR", { ...o, timeZone: "America/Sao_Paulo" });
  return `${parte({ day: "2-digit", month: "2-digit" })} às ${parte({ hour: "2-digit", minute: "2-digit" })}`;
}

/** O que a linha do suplente diz sobre o "Aceito ser suplente" (F3) e o "Estou pronto" (C1). */
export interface AceiteDaLinha {
  /** `true` = selo verde ("aceitou"); `false` = selo cinza ("ainda não aceitou"). */
  aceitou: boolean;
  texto: string;
  /** "Disse que está pronto às 14:32" (só quando a API manda `readyAt` preenchido). */
  pronto: string | null;
}

/**
 * Suplentes F3 no admin: quem já disse "Aceito ser suplente" pode assumir sozinho se o titular sair
 * com a vaga PAGA (F4; vaga sem pagamento nunca sobe sozinha), e quem não disse precisa ser chamado. Só fala quando a API manda o campo (chave
 * da F3 ligada) e a linha ainda está esperando (HELD): suplente já chamado tem o selo próprio.
 */
export function aceiteDaLinha(r: VacancyReserveItem): AceiteDaLinha | null {
  if (r.status !== "HELD" || r.consentGivenAt === undefined) return null;
  const quando = r.consentGivenAt ? diaEHora(r.consentGivenAt) : null;
  const prontoEm = r.readyAt ? diaEHora(r.readyAt) : null;
  const pronto = prontoEm ? `Disse "Estou pronto" em ${prontoEm}` : null;
  if (r.consentGivenAt) {
    return {
      aceitou: true,
      texto: `Aceitou ser suplente${quando ? ` em ${quando}` : ""}: se o titular sair com a vaga paga, pode assumir sozinho`,
      pronto,
    };
  }
  return {
    aceitou: false,
    texto: "Ainda não aceitou ser suplente: se o titular sair, precisa ser chamado",
    pronto,
  };
}
