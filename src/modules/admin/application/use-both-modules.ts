"use client";

import { useQuery } from "@tanstack/react-query";
import { getAllProviders } from "../infrastructure/both-modules-api";

/** Prestadores dos dois módulos (Empresa + Casa), paginação agregada. */
export function useAllProviders() {
  return useQuery({
    queryKey: ["admin", "all-providers"],
    queryFn: getAllProviders,
    staleTime: 60000,
  });
}
