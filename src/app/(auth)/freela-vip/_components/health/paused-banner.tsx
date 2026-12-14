import { PauseCircle } from "lucide-react";
import { pausedBannerText } from "@/modules/admin/application/vip-health-presentation";

/**
 * Faixa de "grupo pausado": nenhuma loja do grupo está no Premium. Nada foi apagado e nenhuma mensagem sai;
 * o grupo volta sozinho quando uma loja voltar ao Premium.
 */
export function PausedBanner({ pausedSince, compact = false }: { pausedSince: string | null | undefined; compact?: boolean }) {
  return (
    <div role="status" className="flex items-start gap-2 rounded-lg border border-[#CBD5E1] bg-[#F1F5F9] px-3 py-2 text-[13px] text-[#334155]">
      <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-medium">{pausedBannerText(pausedSince)}</p>
        {!compact && (
          <p className="text-[12.5px] text-[#475569]">
            Ninguém é chamado e o grupo não é lido. Nada foi apagado: quando uma loja voltar ao Premium, o grupo volta sozinho.
          </p>
        )}
      </div>
    </div>
  );
}
