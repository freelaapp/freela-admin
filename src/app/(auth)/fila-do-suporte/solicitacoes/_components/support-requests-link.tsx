"use client";

import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSupportRequests } from "@/modules/admin/application/use-support-requests";
import { isSupportRequestsDisabled } from "@/modules/admin/application/support-requests-presentation";

/**
 * Atalho "Solicitações N" no cabeçalho da Fila do suporte, a tela que o suporte já deixa aberta:
 * N é quantas solicitações esperam resposta, e se atualiza sozinho a cada 30 s (na fatia 1 é assim
 * que o time fica sabendo de um pedido novo). Enquanto a lista nunca respondeu, ou com as
 * solicitações desligadas na API, o atalho não aparece. Uma atualização que falha por rede não o
 * esconde: fica o último número que chegou.
 */
export function SupportRequestsLink({ enabled }: { enabled: boolean }) {
  const requests = useSupportRequests("open", enabled);
  if (!requests.data || isSupportRequestsDisabled(requests.error)) return null;
  const waiting = requests.data.counts.open;

  return (
    <Button
      asChild
      size="sm"
      variant="outline"
      className={waiting > 0 ? "border-[#eca826] text-[#8a5300]" : undefined}
    >
      <Link
        href="/fila-do-suporte/solicitacoes"
        aria-label={
          waiting === 1
            ? "Solicitações: 1 esperando resposta"
            : `Solicitações: ${waiting} esperando resposta`
        }
      >
        <MessagesSquare className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        Solicitações {waiting}
      </Link>
    </Button>
  );
}
