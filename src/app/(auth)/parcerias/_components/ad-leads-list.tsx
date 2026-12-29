"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type { Column } from "@/components/shared/data-table";
import { ServerDataTable, type ServerFilter } from "@/components/shared/server-data-table";
import { Button } from "@/components/ui/button";
import { formatInstantDate } from "@/lib/date.utils";
import { getAdLead, getAdLeadsPage, type AdLeadRow } from "@/modules/admin/infrastructure/partnerships-api";
import { useServerTable } from "@/modules/shared/application/use-server-table";

const FILTERS: readonly ServerFilter[] = [
  {
    kind: "chips",
    key: "registered",
    label: "Cadastro",
    allLabel: "Todos",
    options: [
      { value: "true", label: "Com cadastro" },
      { value: "false", label: "Sem cadastro" },
    ],
  },
  {
    kind: "chips",
    key: "source",
    label: "Origem",
    allLabel: "Todas",
    options: [
      { value: "AD_CLICK", label: "Clique" },
      { value: "HOMEPAGE_FORM", label: "Formulário" },
    ],
  },
];

/** O CPF vem mascarado. O inteiro é pedido um por vez e não fica guardado. */
function DocumentCell({ lead }: { lead: AdLeadRow }) {
  const [open, setOpen] = useState(false);
  const full = useQuery({
    queryKey: ["admin", "ad-lead-document", lead.id],
    queryFn: () => getAdLead(lead.id),
    enabled: open,
    gcTime: 0,
    retry: false,
  });
  if (!lead.documentMasked) return <>—</>;
  if (full.data) return <span className="whitespace-nowrap">{full.data.cpf || full.data.cnpj || "—"}</span>;
  return (
    <span className="flex flex-wrap items-center justify-end gap-2 md:justify-start">
      <span className="whitespace-nowrap">{lead.documentMasked}</span>
      {lead.documentMasked.includes("*") && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 md:h-8"
          disabled={full.isFetching}
          aria-label={`Ver documento de ${lead.name || "contato sem nome"}`}
          onClick={() => (full.isError ? void full.refetch() : setOpen(true))}
        >
          {full.isFetching ? "Buscando…" : full.isError ? "Falhou. Tentar de novo" : "Ver documento"}
        </Button>
      )}
    </span>
  );
}

const COLUMNS: Column<AdLeadRow>[] = [
  {
    header: "Nome",
    mobile: "title",
    accessor: (lead) => (
      <span className="flex flex-wrap items-center gap-2">
        <span>{lead.name || "—"}</span>
        {!lead.registered && (
          <span className="inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
            Sem cadastro
          </span>
        )}
      </span>
    ),
  },
  { header: "E-mail", accessor: (lead) => <span className="break-all">{lead.email || "—"}</span> },
  { header: "Telefone", accessor: (lead) => lead.phone || "—" },
  { header: "CPF/CNPJ", accessor: (lead) => <DocumentCell lead={lead} /> },
  { header: "Origem", mobile: "more", accessor: (lead) => (lead.source === "AD_CLICK" ? "Clique" : "Formulário") },
  {
    header: "Interações",
    headerTitle: "Quantas vezes a pessoa clicou no anúncio ou mandou o formulário.",
    accessor: (lead) => lead.clicksCount,
  },
  { header: "Último acesso", mobile: "more", accessor: (lead) => formatInstantDate(lead.lastClickedAt) },
];

/** Precisa de `<Suspense>` em volta. Fica dentro de um diálogo: os filtros não vão para o endereço. */
export function AdLeadsList({ partnershipId }: { partnershipId: string }) {
  const table = useServerTable<AdLeadRow, { registered?: string; source?: string }>({
    key: ["admin", "partnerships", partnershipId, "ad-leads-page"],
    fetchPage: (params) => getAdLeadsPage({ ...params, partnershipId }),
    rowId: (lead) => lead.id,
    filterKeys: ["registered", "source"],
    search: true,
    syncUrl: false,
    remember: false,
  });

  return (
    <ServerDataTable
      table={table}
      columns={COLUMNS}
      noun={{ one: "contato", many: "contatos", gender: "m", the: "os contatos" }}
      caption="Quem clicou no anúncio, do acesso mais recente para o mais antigo"
      search={{ placeholder: "Nome, e-mail, telefone, CPF ou CNPJ", phone: true }}
      filters={FILTERS}
      empty={{
        title: "Ninguém ainda.",
        text: "Vincule um anúncio a esta parceria na aba Propagandas: cliques de usuários logados e formulários da home aparecem aqui.",
      }}
    />
  );
}
