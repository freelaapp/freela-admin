"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useVipRole } from "@/modules/admin/application/use-freela-vip";
import { VipGuard } from "./_components/vip-guard";
import { VipHome } from "./_components/health/vip-home";

export default function FreelaVipPage() {
  return (
    <VipGuard>
      <Entry />
    </VipGuard>
  );
}

/**
 * Quem só tem "Aprovar stand-by" (VIP_APPROVE) não lê grupos nem ciclos (a API devolve 403): a entrada manda direto
 * para a fila, a única tela que ele pode usar. A consulta de saúde só monta DEPOIS deste redirecionamento.
 */
function Entry() {
  const router = useRouter();
  const role = useVipRole();
  useEffect(() => {
    if (role.approveOnly) router.replace("/freela-vip/standby");
  }, [role.approveOnly, router]);
  if (role.approveOnly) {
    return (
      <div className="flex items-center justify-center py-16 text-[#94A3B8]">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      </div>
    );
  }
  return <VipHome />;
}
