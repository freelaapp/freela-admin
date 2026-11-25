/**
 * Texto da confirmação de exclusão de uma conta da plataforma, a partir da
 * PRÉVIA da API. Regra do dono (29/09/2026): conta com histórico nunca é apagada
 * de vez — é desativada e anonimizada; o admin precisa saber qual dos dois vai
 * acontecer ANTES de confirmar. Funções puras.
 */
import type {
  UserDeletionPreview,
  UserHistoryCounts,
} from "@/modules/admin/infrastructure/admin-api";

export const DELETE_REASON_MIN = 20;
export const DELETE_CONFIRM_WORD = "EXCLUIR";

export interface UserDeletionDescription {
  tone: "danger" | "warning" | "blocked" | "neutral";
  title: string;
  lines: string[];
  confirmLabel: string;
  canConfirm: boolean;
}

const HISTORY_LABELS: Array<[keyof UserHistoryCounts, string, string]> = [
  ["vacancies", "vaga publicada", "vagas publicadas"],
  ["candidacies", "candidatura", "candidaturas"],
  ["fixedJobs", "vaga fixa ou candidatura a vaga fixa", "vagas fixas ou candidaturas a vaga fixa"],
  ["repasses", "repasse", "repasses"],
  ["walletEntries", "movimentação na carteira", "movimentações na carteira"],
  ["referralsMade", "indicação feita", "indicações feitas"],
  ["referralRewards", "prêmio de indicação", "prêmios de indicação"],
  ["paidSubscriptionCharges", "cobrança de plano paga", "cobranças de plano pagas"],
];

/** "29/11/2031" de um dia civil AAAA-MM-DD (sem passar por fuso). */
function civilDay(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : day;
}

/**
 * Risco trabalhista F4 (6.3, A7; `ux-f3-f4.md` §5.6): o que fica guardado depois da exclusão, só
 * quando a API manda `records` (chave dos registros ligada).
 *
 * Ajuste ao texto do §5.6 pela decisão do dono de 25/11 (obrigação fiscal): CPF e PIS NÃO saem do
 * cadastro, então "documentos" sai da lista do que se apaga e os dados fiscais entram no que fica,
 * com a mesma frase aprovada para o e-mail e a tela de "Excluir a conta" ("e os dados fiscais (CPF e
 * PIS)"). A API não conta os convites na prévia: o "{8} vagas e {2} convites" do §10.5 fica só nas vagas.
 */
export function recordsRetentionLine(records: NonNullable<UserDeletionPreview["records"]>): string {
  const vacancies = `${records.vacancies} ${records.vacancies === 1 ? "vaga" : "vagas"}`;
  const until = records.held
    ? "até o fim do processo que os retém"
    : records.retainedUntil
      ? `até ${civilDay(records.retainedUntil)}`
      : "pelo prazo da lei";
  return `Vamos apagar ou anonimizar foto, contatos e preferências. Os registros das contratações (${vacancies}) e os dados fiscais (CPF e PIS) ficam guardados, bloqueados e com acesso restrito, ${until}, por exigência legal. Depois disso, são apagados.`;
}

/** "3 vagas publicadas", "1 candidatura"… só o que existe. */
export function historyLines(history: UserHistoryCounts): string[] {
  return HISTORY_LABELS.filter(([key]) => (history[key] ?? 0) > 0).map(([key, one, many]) => {
    const n = history[key];
    return `${n} ${n === 1 ? one : many}`;
  });
}

export function describeUserDeletion(
  preview: UserDeletionPreview | undefined,
  loading: boolean,
): UserDeletionDescription {
  if (loading) {
    return {
      tone: "neutral",
      title: "Verificando o histórico da conta…",
      lines: [],
      confirmLabel: "Excluir",
      canConfirm: false,
    };
  }
  if (!preview) {
    return {
      tone: "neutral",
      title: "Não foi possível verificar o histórico da conta.",
      lines: ["Feche e tente de novo. Sem a verificação, a exclusão fica bloqueada."],
      confirmLabel: "Excluir",
      canConfirm: false,
    };
  }

  switch (preview.mode) {
    case "HARD":
      return {
        tone: "danger",
        title: "Sem histórico — a conta será apagada de vez",
        lines: [
          "Não há vagas, candidaturas, pagamentos nem indicações nesta conta.",
          "O cadastro e os perfis são removidos do banco. Não dá para desfazer.",
        ],
        confirmLabel: "Excluir definitivamente",
        canConfirm: true,
      };
    case "SOFT":
      return {
        tone: "warning",
        title: "Esta conta tem histórico — será desativada e anonimizada, não apagada",
        lines: [
          `Histórico: ${historyLines(preview.history).join(", ")}.`,
          "A pessoa não consegue mais entrar e some das listas. Nome, e-mail, telefone, endereço e chaves PIX são apagados; CPF e PIS do freelancer ficam guardados para as obrigações fiscais.",
          "Vagas, serviços, pagamentos e notas continuam para a contabilidade e o suporte.",
          "Vagas abertas são canceladas e candidaturas pendentes, retiradas.",
          // F4 (A7): só com a chave dos registros (a API manda `records`).
          ...(preview.records ? [recordsRetentionLine(preview.records)] : []),
        ],
        confirmLabel: "Desativar e anonimizar",
        canConfirm: true,
      };
    case "BLOCKED":
      return {
        tone: "blocked",
        title: "Não dá para excluir agora",
        lines: preview.blockers,
        confirmLabel: "Excluir",
        canConfirm: false,
      };
    case "ALREADY_DELETED":
    default:
      return {
        tone: "neutral",
        title: "Esta conta já foi excluída.",
        lines: [],
        confirmLabel: "Excluir",
        canConfirm: false,
      };
  }
}
