"use client";

import { useState } from "react";
import { ArrowLeft, Crown, Gift, Loader2, PlusCircle, X } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useNetworkDetail } from "@/modules/admin/application/use-admin-networks";
import { PLAN_LABEL } from "@/modules/admin/domain/assignable-plans";
import { formatCnpj, waiverBadgeLabel } from "@/modules/admin/domain/network-setup";
import type { PlanCode } from "@/modules/admin/infrastructure/subscriptions-api";
import { FeeWaiverDialog, RevokeFeeWaiverDialog } from "./fee-waiver-dialog";
import { NetworkWizard, type OpenNetwork } from "./network-wizard";

const planLabel = (code: string) => PLAN_LABEL[code as PlanCode] ?? code;

/** Detalhe da rede: lojas, plano, semana sem taxa e a taxa cobrada agora. */
export function NetworkDetailView({
  organizationId,
  openWaiver = false,
  onBack,
  onOpenNetwork,
}: {
  organizationId: string;
  /** Abre já o diálogo da semana sem taxa (vindo do fim do assistente), com o motivo "Teste da rede". */
  openWaiver?: boolean;
  onBack: () => void;
  onOpenNetwork: OpenNetwork;
}) {
  const { data, isLoading, isError, refetch } = useNetworkDetail(organizationId);
  const [dialog, setDialog] = useState<"grant" | "revoke" | null>(openWaiver ? "grant" : null);
  const [adding, setAdding] = useState(false);

  const back = (
    <Button variant="ghost" size="sm" onClick={onBack} className="mb-3">
      <ArrowLeft className="w-4 h-4 mr-1" />
      Voltar para Redes
    </Button>
  );

  if (isLoading) {
    return (
      <div>
        {back}
        <p className="py-10 text-center text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
          Carregando a rede…
        </p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div>
        {back}
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Não foi possível carregar a rede. Confira se o link está certo.
          <Button size="sm" variant="outline" className="ml-3" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </div>
      </div>
    );
  }

  const withWaiver = data.stores.filter((s) => s.feeWaiver);

  return (
    <div>
      {back}
      <PageHeader
        title={data.name}
        description={`${data.storeCount} loja(s) · dono: ${data.owner.displayName ?? "—"} · matriz no plano ${planLabel(data.owner.planCode)}`}
        action={
          <div className="flex flex-wrap gap-2 justify-end">
            <Button variant="outline" onClick={() => setAdding((v) => !v)}>
              <PlusCircle className="w-4 h-4 mr-2" />
              {adding ? "Fechar cadastro" : "Adicionar lojas"}
            </Button>
            <Button variant="outline" disabled={withWaiver.length === 0} onClick={() => setDialog("revoke")}>
              <X className="w-4 h-4 mr-2" />
              Encerrar semana sem taxa
            </Button>
            <Button onClick={() => setDialog("grant")}>
              <Gift className="w-4 h-4 mr-2" />
              Dar semana sem taxa
            </Button>
          </div>
        }
      />

      {!data.owner.hasMultiStore && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          A matriz não está no Grandes Redes: o dono só vê as lojas quando o plano estiver ativo.
        </div>
      )}

      <div className="rounded-lg border border-[#e5e5e5] bg-white overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Loja</TableHead>
              <TableHead>CNPJ</TableHead>
              <TableHead>Cidade/UF</TableHead>
              <TableHead>Plano</TableHead>
              <TableHead>Semana sem taxa</TableHead>
              <TableHead>Taxa cobrada agora</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.stores.map((store) => (
              <TableRow key={store.storeId} className={store.isMatriz ? "bg-amber-50/60" : undefined}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-2">
                    {store.isMatriz && <Crown className="w-4 h-4 text-[#eca826]" aria-label="Matriz" />}
                    <span>{store.displayName || store.name}</span>
                    {store.isMatriz && <Badge variant="default">Matriz</Badge>}
                    {!store.isActive && <Badge variant="muted">Inativa</Badge>}
                  </div>
                </TableCell>
                <TableCell className="tabular-nums text-neutral-600">{formatCnpj(store.cnpj)}</TableCell>
                <TableCell className="text-neutral-600">
                  {store.city ? `${store.city}/${store.uf ?? "?"}` : "—"}
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{planLabel(store.planCode)}</Badge>
                </TableCell>
                <TableCell>
                  {store.feeWaiver ? (
                    <Badge variant="success">{waiverBadgeLabel(store.feeWaiver)}</Badge>
                  ) : (
                    <span className="text-neutral-400">—</span>
                  )}
                </TableCell>
                <TableCell className="tabular-nums">{store.effectiveFeePercent}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {adding && (
        <div className="mt-6">
          <h2 className="text-lg font-bold mb-3" style={{ fontFamily: "var(--font-display)" }}>
            Adicionar lojas
          </h2>
          <NetworkWizard
            initialNetwork={{ organizationId: data.organizationId, name: data.name }}
            onOpenNetwork={(id) => {
              setAdding(false);
              onOpenNetwork(id);
            }}
          />
        </div>
      )}

      {dialog === "grant" && (
        <FeeWaiverDialog
          organizationId={organizationId}
          networkName={data.name}
          initialNote={openWaiver ? "Teste da rede" : ""}
          stores={data.stores}
          onClose={() => setDialog(null)} />
      )}
      {dialog === "revoke" && (
        <RevokeFeeWaiverDialog organizationId={organizationId} networkName={data.name} stores={data.stores} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
