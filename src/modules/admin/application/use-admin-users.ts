"use client";

import { useServerTable } from "@/modules/shared/application/use-server-table";
import { getUsersPage, type UserRow } from "../infrastructure/admin-lists-api";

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
