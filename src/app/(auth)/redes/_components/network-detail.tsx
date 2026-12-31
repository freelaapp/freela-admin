"use client";

import { useEffect, useRef, useState } from "react";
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
import { formatCnpj, formatYmdShort, nominalFeePercent, waiverBadgeLabel } from "@/modules/admin/domain/network-setup";
import { isNovaStore, planName } from "@/modules/admin/domain/plan-display";
import { FeeWaiverDialog, RevokeFeeWaiverDialog } from "./fee-waiver-dialog";
import { NetworkWizard, type OpenNetwork } from "./network-wizard";

/** Detalhe da rede: lojas, plano, semana sem taxa e a taxa cobrada agora. */
export function NetworkDetailView({
  organizationId,
  openWaiver = false,
  onWaiverConsumed,
  onBack,
  onOpenNetwork,
}: {
  organizationId: string;
  /**
   * Vindo do fim do assistente (`?semana=1`): abre o diálogo da semana sem taxa quando a lista de lojas
   * estiver atualizada, com o motivo "Teste da rede".
   */
  openWaiver?: boolean;
  /** Chamado ao abrir o diálogo por `openWaiver`: a página tira `&semana=1` da URL (recarregar não reabre). */
  onWaiverConsumed?: () => void;
  onBack: () => void;
  onOpenNetwork: OpenNetwork;
}) {
  const { data, isLoading, isError, isFetching, refetch } = useNetworkDetail(organizationId);
  const [dialog, setDialog] = useState<"grant" | "revoke" | null>(null);
  // Lojas novas pré-marcadas e o motivo sugerido quando o diálogo vem do fim do assistente; muda a cada abertura.
  const [grantPreset, setGrantPreset] = useState<{ key: number; ids?: string[]; note: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const consumedWaiver = useRef(false);

  // Abre por evento, não por valor inicial: o detalhe pode já estar montado quando `semana=1` chega, e a lista
  // em cache (sem as lojas novas) não pode ser usada: espera o refetch terminar.
  useEffect(() => {
    if (!openWaiver || consumedWaiver.current || !data || isFetching) return;
    consumedWaiver.current = true;
    setGrantPreset({ key: Date.now(), note: "Teste da rede" });
    setDialog("grant");
    onWaiverConsumed?.();
  }, [openWaiver, data, isFetching, onWaiverConsumed]);

  const openGrant = (ids?: string[], note = "") => {
    setGrantPreset({ key: Date.now(), ids, note });
    setDialog("grant");
  };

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
        description={`${data.storeCount} loja(s) · dono: ${data.owner.displayName ?? "—"} · matriz no plano ${planName(data.owner.planCode, { display: data.owner.display })}`}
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
            <Button onClick={() => openGrant()}>
              <Gift className="w-4 h-4 mr-2" />
              Dar semana sem taxa
            </Button>
          </div>
        }
      />

      {!data.owner.hasMultiStore && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          A matriz não está no plano Premium: o dono só vê as lojas quando o plano estiver ativo.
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
              <TableHead>Taxa</TableHead>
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
                  <Badge variant="outline">{planName(store.planCode, { display: store.display })}</Badge>
                </TableCell>
                <TableCell>
                  {store.feeWaiver ? (
                    <Badge variant="success">{waiverBadgeLabel(store.feeWaiver)}</Badge>
                  ) : (
                    <span className="text-neutral-400">—</span>
                  )}
                </TableCell>
                <TableCell className="tabular-nums">
                  {isNovaStore(store) ? (
                    // Tabela nova: taxa em reais, com o texto da API. Nunca porcentagem.
                    <span className="block min-w-[12rem] whitespace-normal">
                      {store.display?.feeLabel ?? "Tabela nova: taxa em reais"}
                    </span>
                  ) : store.feeWaiver ? (
                    <>
                      <span>
                        {store.effectiveFeePercent}% em turnos até {formatYmdShort(store.feeWaiver.untilDate)}
                      </span>
                      <span className="block text-xs text-neutral-500">
                        {nominalFeePercent(store.planCode) === 0
                          ? "plano já sem taxa"
                          : `turno depois: ${nominalFeePercent(store.planCode) ?? "?"}% (${planName(store.planCode, { display: store.display })})`}
                      </span>
                    </>
                  ) : (
                    `${store.effectiveFeePercent}%`
                  )}
                </TableCell>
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
            initialNetwork={{
              organizationId: data.organizationId,
              name: data.name,
              ownerUserId: data.owner.userId,
              ownerCnpj: data.stores.find((st) => st.isMatriz)?.cnpj ?? null,
            }}
            onOpenNetwork={(id, opts) => {
              setAdding(false);
              if (opts?.openWaiver && id === organizationId) {
                // Sem passar pela URL: espera a lista com as lojas novas e abre só com elas marcadas.
                void refetch().then(() => openGrant(opts.storeIds, "Teste da rede"));
                return;
              }
              if (id !== organizationId) onOpenNetwork(id, opts);
            }}
          />
        </div>
      )}

      {dialog === "grant" && (
        <FeeWaiverDialog
          key={grantPreset?.key}
          organizationId={organizationId}
          networkName={data.name}
          initialNote={grantPreset?.note ?? ""}
          initialSelected={grantPreset?.ids && grantPreset.ids.length > 0 ? grantPreset.ids : undefined}
          stores={data.stores}
          onClose={() => setDialog(null)} />
      )}
      {dialog === "revoke" && (
        <RevokeFeeWaiverDialog organizationId={organizationId} networkName={data.name} stores={data.stores} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
