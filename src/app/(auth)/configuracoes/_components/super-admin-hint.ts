/**
 * Dica dos controles travados do card "WhatsApp oficial (Meta)": a API só
 * aceita mudança de super-admin em `/v1/admins/notification-events` (o GET
 * segue aberto, por isso o card continua visível em modo leitura).
 */
export const SUPER_ADMIN_ONLY_HINT = "Só super administradores podem mudar.";

/** Rodízio (F3): liberar turnos a mais e marcar "conta separada" só o super-admin faz. */
export const SUPER_ADMIN_RELEASE_HINT = "Só super administradores podem liberar.";

/** Risco trabalhista, F4 (A6): abrir e encerrar a retenção por processo só o super-admin faz. */
export const SUPER_ADMIN_LEGAL_HOLD_HINT = "Só super administradores podem abrir ou encerrar a retenção.";
