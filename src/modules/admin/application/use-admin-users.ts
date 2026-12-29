"use client";

import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { getAdminUsers, type AdminUsersQuery } from "../infrastructure/admin-api";
import { useServerTable } from "@/modules/shared/application/use-server-table";
import { getUsersPage, type UserRow } from "../infrastructure/admin-lists-api";

export function useAdminUsers(params: AdminUsersQuery = {}) {
  return useQuery({
    queryKey: ["admin", "users", params],
    queryFn: () => getAdminUsers(params),
    staleTime: 30000,
    // Mantém a página anterior visível enquanto a próxima carrega (paginação/busca
    // não voltam ao spinner de tela cheia — só o overlay do DataTable).
    placeholderData: keepPreviousData,
  });
}

/**
 * Usuários, uma página por vez, direto do banco. A chave fica sob `["admin", "users"]`: editar e
 * excluir já relêem a lista por ela. `?busca=` vem do "Abrir em Usuários" da tela de Indicações.
 */
export function useUsersPage(enabled: boolean) {
  return useServerTable<UserRow, { status: string | undefined }>({
    key: ["admin", "users", "list"],
    fetchPage: getUsersPage,
    rowId: (row) => row.id,
    filterKeys: ["status"],
    filterValues: { status: ["DELETED", "PENDING"] },
    defaultSort: "-createdAt",
    sortValues: ["createdAt", "-createdAt"],
    search: true,
    initialSearchParam: "busca",
    enabled,
  });
}
