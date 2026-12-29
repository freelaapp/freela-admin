/**
 * Permissões do painel admin — uma chave por área/menu.
 *
 * Espelha `api-freela/src/shared/auth/domain/admin-permission.ts`. A API é a
 * fonte da verdade (o catálogo com rótulos vem de
 * `GET /v1/admins/panel-users/permissions`); esta lista existe para tipar as
 * chamadas de `hasPermission()` e para o front ter um fallback de rótulos caso
 * o catálogo não carregue.
 *
 * Regras:
 * - `SUPER_ADMIN` ignora a lista: tem acesso a tudo, sempre.
 * - Demais admins só entram na área se a chave estiver em `permissions`.
 * - Áreas fora desta lista (dashboard, catálogo, cidades, cupons, pipeline,
 *   relatórios, treinamentos, configurações, fretes, entregas) seguem abertas a
 *   qualquer admin logado.
 */
export const ADMIN_PERMISSIONS = [
  "FINANCE",
  "WALLETS",
  "WHATSAPP_GROUPS",
  "ADVERTISEMENTS",
  "PARTNERSHIPS",
  "CONSULTANTS",
  "FIXED_JOBS",
  "CASA_VACANCIES",
  "JOBS",
  "USERS",
  "FREELANCERS",
  "COMPANIES",
  "SUBSCRIPTIONS",
  "REFERRALS",
  "INSURANCE",
  "VIP_ADMIN",
  "VIP_BACKGROUND",
  "VIP_READONLY",
  "VIP_APPROVE",
  "ORIENTATION",
] as const;

/**
 * Risco trabalhista, F4 (A3): "Registros de prova" (ficha da contratação, CSV, retenções). Só existe
 * com `HIRING_RECORDS_ENABLED` na API, que só o manda no catálogo (`GET /v1/admins/panel-users/permissions`)
 * e na sessão (`/me`) com a chave. Fica FORA de `ADMIN_PERMISSIONS` de propósito: essa lista é o
 * fallback da tela de admins quando o catálogo não carrega, e a tela não pode oferecer `RECORDS` com a
 * chave desligada. Nasce só para o super-admin (que tem tudo, sempre).
 */
export const RECORDS_PERMISSION = "RECORDS" as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number] | typeof RECORDS_PERMISSION;

/** Central de casos: qualquer uma das três áreas abre a lista (a mesma regra da API). */
export const CASES_PERMISSIONS: readonly AdminPermission[] = ["JOBS", "FREELANCERS", "FINANCE"];

/** Rótulos em PT (fallback local do catálogo servido pela API). */
export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, string> = {
  FINANCE: "Financeiro",
  WALLETS: "Carteiras",
  WHATSAPP_GROUPS: "Grupos WhatsApp",
  ADVERTISEMENTS: "Propagandas",
  PARTNERSHIPS: "Parcerias",
  CONSULTANTS: "Consultores",
  FIXED_JOBS: "Vagas Fixas (CLT)",
  CASA_VACANCIES: "Vagas Casa",
  JOBS: "Jobs",
  USERS: "Usuários",
  FREELANCERS: "Freelancers",
  COMPANIES: "Empresas",
  SUBSCRIPTIONS: "Assinaturas",
  REFERRALS: "Indicações",
  INSURANCE: "Seguro IZA",
  VIP_ADMIN: "Freela VIP",
  VIP_BACKGROUND: "Freela VIP — Antecedentes",
  VIP_READONLY: "Freela VIP — Leitura",
  VIP_APPROVE: "Freela VIP — Aprovar stand-by",
  // F4 (Q27): vocabulário neutro, sem condição. A API manda o mesmo rótulo com a orientação ligada.
  ORIENTATION: "Orientação de uso",
  RECORDS: "Registros de prova",
};

/**
 * Rótulo de uma permissão: o do catálogo da API quando veio, senão o fallback local, senão a própria
 * chave. Código desconhecido (área nova da API) nunca quebra a tela.
 */
export function adminPermissionLabel(
  key: string,
  catalog?: ReadonlyArray<{ key: string; label: string }> | null,
): string {
  const fromApi = catalog?.find((p) => p.key === key)?.label;
  if (fromApi) return fromApi;
  return (ADMIN_PERMISSION_LABELS as Record<string, string>)[key] ?? key;
}

export type AdminRole = "ADMIN" | "SUPER_ADMIN" | "RECRUITER";

/** Sessão do admin logado, como devolvida por `GET /v1/admins/me`. */
export interface AdminSession {
  id: string;
  email: string;
  name: string | null;
  role: AdminRole | string;
  permissions: string[];
  isActive: boolean;
}
