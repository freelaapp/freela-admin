"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/modules/auth/application/use-auth";
import { RECORDS_PERMISSION } from "@/modules/auth/domain/permissions";
import { getPanelUserPermissions } from "@/modules/admin/infrastructure/panel-users-api";

/**
 * Risco trabalhista, F4 (A3, Q29): quem vê os botões da ficha da contratação, do CSV e das retenções.
 *
 * - Admin comum: só com `RECORDS` na sessão (`/me`). A API só manda `RECORDS` com a chave dos registros
 *   (`HIRING_RECORDS_ENABLED`) ligada: com ela desligada, a permissão some da sessão e os botões também.
 * - Super-admin: `hasPermission` dá `true` para tudo, então não serve aqui (com a chave desligada os
 *   botões apareceriam e levariam a um 404). Ele vê os botões quando o catálogo de permissões da API
 *   (`GET /v1/admins/panel-users/permissions`, só super-admin) traz `RECORDS`, ou seja, com a chave.
 *   Mesma `queryKey` do `useAdminPanelPermissions` (a tela de admins), para o cache ser um só.
 *
 * Carregando, com erro ou sem resposta: `false` (nenhum botão de prova aparece por engano).
 */
export function useRecordsAccess(): boolean {
  const auth = useAuth();
  const isSuperAdmin = auth.isSuperAdmin === true;
  const catalog = useQuery({
    queryKey: ["admin", "panel-users", "permissions"],
    queryFn: getPanelUserPermissions,
    enabled: isSuperAdmin,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
  if (isSuperAdmin) {
    return (catalog.data ?? []).some((p) => p.key === RECORDS_PERMISSION);
  }
  // `permissions` é a lista crua de `/me` (vazia para o super-admin, que já saiu acima).
  return (auth.permissions ?? []).includes(RECORDS_PERMISSION);
}
