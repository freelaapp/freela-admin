"use client";

import { useQueuePages } from "@/modules/shared/application/use-queue-pages";
import {
  listInactiveAccounts,
  type InactiveAccountsFilter,
} from "../infrastructure/inactive-accounts-api";

/** A lista das contas paradas (só leitura), uma página por vez. */
export function useInactiveAccounts(filter: InactiveAccountsFilter, enabled: boolean) {
  return useQueuePages({
    queryKey: ["admin", "inactive-accounts", filter],
    fetchPage: (cursor) => listInactiveAccounts(filter, cursor),
    rowsOf: (page) => page.items,
    rowId: (item) => item.userId,
    enabled,
    staleTime: 60_000,
    retry: 1,
  });
}
