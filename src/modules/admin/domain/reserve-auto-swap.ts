/**
 * Troca automática entre os suplentes da empresa (decisão do Diego, 25/11/2026), no texto do Admin
 * (terceira pessoa: o suporte age em nome da empresa). Quem a empresa pôs na ordem já está aprovado:
 * se alguém sair, o próximo da lista é chamado sem novo pedido de aprovação. O texto da empresa
 * (site e app) é outro: "Ao confirmar esta ordem, você aprova estes profissionais…".
 * Sem a palavra "escala" (linguagem do cliente).
 */
export const RESERVE_AUTO_SWAP_TITLE = "Troca automática entre os suplentes";
export const RESERVE_AUTO_SWAP_BODY =
  "Ao confirmar esta ordem em nome da empresa, o suporte registra que a empresa aprova estes profissionais. Se alguém sair, o próximo da lista é chamado automaticamente, sem novo pedido de aprovação à empresa.";
/** Só quando a API indica que o OK da empresa está ativo (`approvalRequests` na visão dos suplentes). */
export const RESERVE_AUTO_SWAP_EXTRA =
  "Se a lista acabar, o Freela só confirma outra pessoa com o OK da empresa.";
