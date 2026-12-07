"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useVipRole } from "@/modules/admin/application/use-freela-vip";
import { VipGuard } from "../_components/vip-guard";
import { CyclesScreen } from "../_components/legacy/cycles-screen";

export default function FreelaVipAdvancedPage() {
  return (
    <VipGuard>
      <Entry />
    </VipGuard>
  );
}

/** Funil por ciclos (a antiga entrada de /freela-vip). Quem só aprova stand-by vai direto para a fila. */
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
  return <CyclesScreen />;
}
