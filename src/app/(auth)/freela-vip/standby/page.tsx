"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { VipGuard } from "../_components/vip-guard";
import { StandbyQueue } from "../_components/standby-queue";

export default function VipStandbyPage() {
  const router = useRouter();
  return (
    <VipGuard>
      <div className="flex flex-col gap-4 px-4 pb-8 sm:px-6">
        <PageHeader
          title="Stand-by do Freela VIP"
          description="Pessoas que aceitaram o convite e esperam a análise da equipe. Quem está aqui ainda não vê as vagas VIP."
          action={
            <Button variant="outline" onClick={() => router.push("/freela-vip/avancado")}>
              <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Ciclos
            </Button>
          }
        />
        <StandbyQueue />
      </div>
    </VipGuard>
  );
}
