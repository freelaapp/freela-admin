"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createRotationRelease,
  createRotationSplit,
  getRotationEmployers,
  getRotationReport,
  getRotationSummary,
  listRotationReleases,
  revokeRotationRelease,
  revokeRotationSplit,
  type CreateReleaseBody,
  type ReportFilters,
} from "../infrastructure/rotation-api";
import { isRotationDisabled } from "./rotation-presentation";

const KEY = ["admin", "rotation"] as const;

/** Nada de tentar de novo no 404 `FEATURE_DISABLED` (chave desligada na API). */
function retryUnlessDisabled(count: number, error: unknown) {
  return !isRotationDisabled(error) && count < 1;
}

/** O modo, os 5 números e a frase pronta. Com `OFF` a API responde 200 com tudo nulo. */
export function useRotationSummary(enabled = true) {
  return useQuery({
    queryKey: [...KEY, "summary"],
    queryFn: getRotationSummary,
    enabled,
    staleTime: 30_000,
    retry: retryUnlessDisabled,
  });
}

export function useRotationReport(filters: ReportFilters, enabled = true) {
  return useQuery({
    queryKey: [...KEY, "report", filters],
    queryFn: () => getRotationReport(filters),
    enabled,
    staleTime: 30_000,
    retry: retryUnlessDisabled,
  });
}

export function useRotationEmployers(enabled = true) {
  return useQuery({
    queryKey: [...KEY, "employers"],
    queryFn: getRotationEmployers,
    enabled,
    staleTime: 30_000,
    retry: retryUnlessDisabled,
  });
}

export function useRotationReleases(enabled = true) {
  return useQuery({
    queryKey: [...KEY, "releases"],
    queryFn: () => listRotationReleases({ active: true }),
    enabled,
    staleTime: 15_000,
    retry: retryUnlessDisabled,
  });
}

/** Liberar, desfazer e marcar mudam o relatório, as liberações e as listas das vagas abertas. */
function useInvalidateRotation() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: KEY }),
      qc.invalidateQueries({ queryKey: ["admin", "vacancy-candidacies"] }),
      qc.invalidateQueries({ queryKey: ["admin", "vacancy-reserves"] }),
      qc.invalidateQueries({ queryKey: ["admin", "selection-round"] }),
      qc.invalidateQueries({ queryKey: ["admin", "vacancy-compatible-freelancers"] }),
    ]);
}

export function useCreateRotationRelease() {
  const invalidate = useInvalidateRotation();
  return useMutation({
    mutationFn: (body: CreateReleaseBody) => createRotationRelease(body),
    onSuccess: invalidate,
  });
}

export function useRevokeRotationRelease() {
  const invalidate = useInvalidateRotation();
  return useMutation({
    mutationFn: (input: { id: string; reason: string }) => revokeRotationRelease(input.id, input.reason),
    onSuccess: invalidate,
  });
}

export function useCreateRotationSplit() {
  const invalidate = useInvalidateRotation();
  return useMutation({
    mutationFn: (input: { contractorId: string; reason: string }) =>
      createRotationSplit(input.contractorId, input.reason),
    onSuccess: invalidate,
  });
}

export function useRevokeRotationSplit() {
  const invalidate = useInvalidateRotation();
  return useMutation({
    mutationFn: (input: { id: string; reason: string }) => revokeRotationSplit(input.id, input.reason),
    onSuccess: invalidate,
  });
}
