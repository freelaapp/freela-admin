"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { downloadBlob } from "@/lib/download-blob";
import {
  closeLegalHold,
  createLegalHold,
  downloadHiringRecordCsv,
  exportRecords,
  getHiringRecord,
  listLegalHolds,
  printHiringRecord,
  type LegalHoldKind,
  type LegalHoldSubjectType,
  type RecordsExportBody,
  type RecordsSubject,
} from "@/modules/admin/infrastructure/hiring-record-api";
import {
  exportInvitations,
  type InvitationsExportBody,
} from "@/modules/admin/infrastructure/invitations-api";

/** Risco trabalhista F4 (6.3; A4–A6): ficha, impressão, CSV e retenção por processo. */

export const hiringRecordKey = (vacancyId: string) => ["admin", "hiring-record", vacancyId] as const;
export const legalHoldsKey = (subjectType: string, subjectId: string) =>
  ["admin", "legal-holds", subjectType, subjectId] as const;

/** A ficha. Abrir grava `VIEW` na trilha da API: sem `refetchOnWindowFocus`, para não gravar à toa. */
export function useHiringRecord(vacancyId: string | null) {
  return useQuery({
    queryKey: hiringRecordKey(vacancyId ?? ""),
    queryFn: () => getHiringRecord(vacancyId as string),
    enabled: !!vacancyId,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 5 * 60 * 1000,
  });
}

export function usePrintHiringRecord(vacancyId: string) {
  return useMutation({ mutationFn: () => printHiringRecord(vacancyId) });
}

export function useDownloadHiringRecordCsv(vacancyId: string) {
  return useMutation({
    mutationFn: async () => {
      const file = await downloadHiringRecordCsv(vacancyId);
      downloadBlob(file.blob, file.filename);
      return file;
    },
  });
}

/** Exportar registros (A5) ou o CSV dos convites (A1): os dois com motivo ou retenção no corpo. */
export function useExportSubjectFile(
  subject: RecordsSubject,
  target: "records" | "invitations",
) {
  return useMutation({
    mutationFn: async (body: RecordsExportBody & InvitationsExportBody) => {
      const file =
        target === "records" ? await exportRecords(subject, body) : await exportInvitations(subject, body);
      downloadBlob(file.blob, file.filename);
      return file;
    },
  });
}

/** `data === null`: chave desligada (nada aparece). */
export function useLegalHolds(
  subjectType: LegalHoldSubjectType,
  subjectId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: legalHoldsKey(subjectType, subjectId ?? ""),
    queryFn: () => listLegalHolds(subjectType, subjectId as string),
    enabled: enabled && !!subjectId,
    retry: false,
  });
}

export function useCreateLegalHold(subjectType: LegalHoldSubjectType, subjectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { kind: LegalHoldKind; reference: string; reason: string }) =>
      createLegalHold({ subjectType, subjectId, ...body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: legalHoldsKey(subjectType, subjectId) });
      if (subjectType === "VACANCY") void qc.invalidateQueries({ queryKey: hiringRecordKey(subjectId) });
    },
  });
}

export function useCloseLegalHold(subjectType: LegalHoldSubjectType, subjectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; reason: string; expectedVersion: number }) =>
      closeLegalHold(input.id, { reason: input.reason, expectedVersion: input.expectedVersion }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: legalHoldsKey(subjectType, subjectId) });
      if (subjectType === "VACANCY") void qc.invalidateQueries({ queryKey: hiringRecordKey(subjectId) });
    },
  });
}
