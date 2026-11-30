"use client";

import { useQuery } from "@tanstack/react-query";
import {
  listInactiveAccounts,
  type InactiveAccountsFilter,
} from "../infrastructure/inactive-accounts-api";

/** A lista das contas paradas (só leitura). */
export function useInactiveAccounts(filter: InactiveAccountsFilter, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "inactive-accounts", filter],
    queryFn: () => listInactiveAccounts(filter),
    enabled,
    staleTime: 60_000,
    retry: 1,
  });
}
