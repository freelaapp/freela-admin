"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { NetworkList } from "./_components/network-list";
import { NetworkDetailView } from "./_components/network-detail";
import { NetworkWizard } from "./_components/network-wizard";

/**
 * Redes: a equipe monta a rede de um cliente (dono, CNPJs, lojas) e dá a "semana sem taxa".
 * Sem `?org=` abre o assistente de 4 passos; com `?org=<organizationId>` abre o detalhe da rede.
 * `useSearchParams` pede Suspense (mesmo padrão de Campanhas).
 */
export default function RedesPage() {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
          Carregando…
        </p>
      }
    >
      <RedesContent />
    </Suspense>
  );
}

function RedesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const org = params.get("org");
  const openNetwork = (organizationId: string, options?: { openWaiver?: boolean; storeIds?: string[] }) =>
    router.push(`/redes?org=${encodeURIComponent(organizationId)}${options?.openWaiver ? "&semana=1" : ""}`);

  if (org) {
    return (
      <NetworkDetailView
        organizationId={org}
        openWaiver={params.get("semana") === "1"}
        onWaiverConsumed={() => router.replace(`/redes?org=${encodeURIComponent(org)}`)}
        onOpenNetwork={openNetwork}
        onBack={() => router.push("/redes")}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Redes"
        description="Veja as redes cadastradas e as lojas de cada uma, ou monte a rede de um cliente: busque o dono abaixo. A semana sem taxa se dá e se encerra dentro da rede."
      />
      <NetworkList onOpenNetwork={(id) => openNetwork(id)} />
      <NetworkWizard onOpenNetwork={openNetwork} />
    </div>
  );
}
