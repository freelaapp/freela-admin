"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  exportInvitations,
  getInvitations,
  type InvitationsExportBody,
  type InvitationsQuery,
  type InvitationsSubject,
} from "@/modules/admin/infrastructure/invitations-api";
import { downloadBlob } from "@/lib/download-blob";

/** Risco trabalhista F4 (A1): a lista de convites e respostas de um freelancer ou de uma empresa. */
export function useInvitations(subject: InvitationsSubject | null, query: InvitationsQuery) {
  const id = subject ? (subject.kind === "provider" ? subject.providerGlobalId : subject.contractorId) : null;
  return useQuery({
    queryKey: [
      "admin",
      "invitations",
      subject?.kind ?? null,
      id,
      query.from,
      query.to,
      query.contractorId ?? null,
      query.providerGlobalId ?? null,
      query.page ?? 1,
    ],
    queryFn: () => getInvitations(subject as InvitationsSubject, query),
    enabled: !!subject && !!id,
    retry: false,
  });
}

/** "Baixar CSV" da lista (precisa de `RECORDS`): baixa o arquivo por blob. */
export function useExportInvitations(subject: InvitationsSubject | null) {
  return useMutation({
    mutationFn: async (body: InvitationsExportBody) => {
      if (!subject) throw new Error("sem assunto");
      const file = await exportInvitations(subject, body);
      downloadBlob(file.blob, file.filename);
      return file;
    },
  });
}
