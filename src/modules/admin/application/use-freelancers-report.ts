"use client";

import { useQuery } from "@tanstack/react-query";
import { getFreelancersReport, type FreelancersReportKind } from "../infrastructure/admin-lists-api";

/** Um relatório de freelancers, só quando escolhido (`null` = não busca). A API guarda por 5 min. */
export function useFreelancersReport(by: FreelancersReportKind | null) {
  return useQuery({
    queryKey: ["admin", "reports", "freelancers", by],
    queryFn: () => getFreelancersReport(by!),
    enabled: by !== null,
    staleTime: 60_000,
  });
}
