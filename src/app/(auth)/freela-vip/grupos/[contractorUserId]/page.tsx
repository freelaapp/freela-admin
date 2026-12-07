"use client";

import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { VipGuard } from "../../_components/vip-guard";
import { GroupRoute } from "../../_components/health/group-page";

export default function VipGroupPage() {
  return (
    <VipGuard>
      {/* ?secao= na URL: useSearchParams pede um Suspense acima no App Router. */}
      <Suspense fallback={<div className="flex justify-center py-12 text-[#94A3B8]"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /></div>}>
        <GroupRoute />
      </Suspense>
    </VipGuard>
  );
}
