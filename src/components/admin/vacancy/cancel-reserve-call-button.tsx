"use client";

import { Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { useCancelReserveCall } from "@/modules/admin/application/use-vacancy-reserves";

/**
 * "Cancelar a chamada (manter {Ana})" no cartão do suplente chamado (desenho de 07/12). É o mesmo
 * cancelamento da seção Suplentes (mesma confirmação, mesma rota e mesmos avisos); o titular
 * continua na vaga.
 */
export function CancelReserveCallButton({
  vacancyId,
  callId,
  titularNome,
}: {
  vacancyId: string;
  callId: string;
  /** Primeiro nome do titular que continua na vaga; ausente = vaga sem titular. */
  titularNome?: string | null;
}) {
  const cancelar = useCancelReserveCall(vacancyId);
  const rotulo = titularNome ? `Cancelar a chamada (manter ${titularNome})` : "Cancelar a chamada";

  async function onClick() {
    const texto = titularNome
      ? `Cancelar a chamada? ${titularNome} continua na vaga.`
      : "Cancelar a chamada do suplente?";
    if (!window.confirm(texto)) return;
    try {
      await cancelar.mutateAsync(callId);
      toast.success("Chamada cancelada.");
    } catch (e) {
      toast.error(getAxiosErrorMessage(e, "Não foi possível cancelar a chamada."));
    }
  }

  return (
    <button
      type="button"
      onClick={() => void onClick()}
      disabled={cancelar.isPending}
      className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-50 disabled:opacity-60 sm:min-h-9 sm:w-auto"
    >
      {cancelar.isPending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        <X className="h-3.5 w-3.5" aria-hidden />
      )}
      {rotulo}
    </button>
  );
}
