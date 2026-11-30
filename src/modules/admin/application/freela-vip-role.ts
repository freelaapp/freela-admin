import type { AdminPermission } from "@/modules/auth/domain/permissions";

/** Permissões que dão acesso à área Freela VIP (qualquer uma). */
export const VIP_PERMISSIONS_ANY = ["VIP_ADMIN", "VIP_READONLY", "VIP_BACKGROUND", "VIP_APPROVE"] as const;

export interface VipRole {
  /** Opera o funil (ciclos, convites, mover, aprovar/reprovar, config). */
  canAdmin: boolean;
  /** Vê certidões e decide apto/não apto. */
  canBackground: boolean;
  /** Sem PII e sem ações do funil (leitura ou só-antecedentes). */
  readOnly: boolean;
  /** Aprova ou não aprova quem está em stand-by (Rebeca e super-admin). */
  canApprove: boolean;
  /** Entra na área. */
  canView: boolean;
  /** Lê ciclos, VIPs ativos e grupos (a API exige VIP_ADMIN, VIP_READONLY ou VIP_BACKGROUND; VIP_APPROVE não basta). */
  canReadPanels: boolean;
  /** Só aprova o stand-by: a única tela que a API abre para ele é a fila. */
  approveOnly: boolean;
}

/**
 * Papel VIP a partir do `hasPermission` da sessão. Puro: a UI esconde o que o
 * papel não permite, mas a API continua a autoridade (um 403 vira toast).
 */
export function vipRoleFromPermissions(has: (p: AdminPermission) => boolean): VipRole {
  const canAdmin = has("VIP_ADMIN");
  const canBackground = has("VIP_BACKGROUND");
  const canRead = has("VIP_READONLY");
  const canApprove = has("VIP_APPROVE");
  const canReadPanels = canAdmin || canBackground || canRead;
  return {
    canAdmin,
    canBackground,
    readOnly: !canAdmin,
    canApprove,
    canView: canReadPanels || canApprove,
    canReadPanels,
    approveOnly: canApprove && !canReadPanels,
  };
}
