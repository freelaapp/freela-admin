"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import type { GetAdminProvidersParams } from "../infrastructure/admin-api";
import {
  fetchAllAdminProviders,
  providerSignupDate,
  type ProviderExportItem,
} from "../infrastructure/providers-export-api";
import { buildCsvBlob } from "@/lib/csv";
import { formatInstantDate } from "@/lib/date.utils";
import { formatPhoneBr } from "@/lib/utils";
import { ACCOUNT_LABEL } from "./freelancers-status-presentation";

/** "garcom_bartender" → "Garcom Bartender" (mesma regra da tabela). */
export function formatCargo(value: string): string {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** Os filtros mandados para a listagem (sem page/limit). */
export type ExportProvidersFilters = Omit<GetAdminProvidersParams, "page" | "limit">;

const CSV_HEADER = [
  "Nome",
  "E-mail",
  "Telefone",
  "Cidade",
  "UF",
  "Cargo principal",
  "Cargos disponíveis",
  "Avaliação",
  "Trabalhos concluídos",
  "Score",
  "Status",
  "Prioridade",
  "Data de cadastro (conta)",
  "Perfil B&R criado em",
];

function statusLabel(p: ProviderExportItem): string {
  // D5, fatia B: com a API nova, a situação da conta (quem pediu exclusão não é "Banido").
  if (p.accountStatus) return ACCOUNT_LABEL[p.accountStatus];
  if (p.banned === true) return "Banido";
  return p.isActive ? "Ativo" : "Inativo";
}

function toCsvRow(p: ProviderExportItem): (string | number)[] {
  const signup = providerSignupDate(p);
  return [
    p.name || (p.jobTitle ? `Profissional (${p.jobTitle})` : "Sem nome"),
    p.email ?? "",
    p.phone ? formatPhoneBr(p.phone) : "",
    p.city ?? "",
    p.uf ?? "",
    p.jobTitle ? formatCargo(p.jobTitle) : "",
    (p.services ?? []).map(formatCargo).join(", "),
    p.avaliacao != null && p.avaliacao > 0 ? p.avaliacao.toFixed(1).replace(".", ",") : "",
    p.trabalhos ?? 0,
    p.score ?? "",
    statusLabel(p),
    p.lowPriority === true ? "Baixa" : "Normal",
    // Quando a API ainda não manda `userCreatedAt`, a coluna da conta fica
    // vazia em vez de mentir com a data do perfil.
    signup.isAccount && signup.value ? formatInstantDate(signup.value) : "",
    p.createdAt ? formatInstantDate(p.createdAt) : "",
  ];
}

const count = (n: number) => n.toLocaleString("pt-BR");

/**
 * A planilha de freelancers **respeitando os filtros da tela** e varrendo todas as páginas, no
 * formato que o `ExportButton` salva. Até a exportação sair pela API, para em 100 mil linhas e diz.
 */
export function useExportProviders() {
  const download = useCallback(async (filters: ExportProvidersFilters, signal: AbortSignal) => {
    const { rows, total, truncated } = await fetchAllAdminProviders(filters, signal);
    if (truncated && !signal.aborted) {
      toast.warning(
        `A planilha saiu cortada: ${count(rows.length)} de ${count(total)} freelancers. Filtre e baixe em partes.`,
        { duration: 15_000 },
      );
    }
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    return {
      blob: buildCsvBlob(CSV_HEADER, rows.map(toCsvRow)),
      filename: `freelancers-${today}.csv`,
    };
  }, []);

  return { download };
}
