"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DIALOG_BODY,
  DIALOG_FIT,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useKeepPrestartFreelancer } from "@/modules/admin/application/use-support-cases";
import {
  prestartKeepCopy,
  prestartNoReplyView,
} from "@/modules/admin/application/support-queue-presentation";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";

/**
 * "Manter o freelancer" no caso da confirmação do dia sem resposta (pedido do Diego, 17/12/2026):
 * o suporte ligou e a pessoa disse que vai. É o mesmo "Confirmar por telefone" da tela da vaga —
 * a empresa recebe o aviso de que confirmou —, por isso o cartão nunca envia direto: este diálogo
 * diz o que acontece e só então confirma. O caso fecha sozinho em até 1 minuto (o agendador da
 * Fila vê a confirmação). Durante o envio nada fecha o diálogo.
 */
export function PrestartKeepDialog({
  item,
  onClose,
}: {
  item: SupportCaseItem;
  onClose: () => void;
}) {
  const confirm = useKeepPrestartFreelancer(item.vacancyId);
  const [formError, setFormError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const view = prestartNoReplyView(item);
  const keep = view?.keep ?? null;
  const copy = prestartKeepCopy(keep?.firstName ?? "o freelancer");
  const place = [item.vacancy.companyName, `${item.vacancy.dayLabel} ${item.vacancy.startLabel}`]
    .filter(Boolean)
    .join(" · ");

  async function submit() {
    if (!keep || confirm.isPending) return;
    setFormError(null);
    try {
      const result = await confirm.mutateAsync(keep.candidacyId);
      toast.success(
        result?.status === "already_confirmed"
          ? `${keep.firstName} já tinha confirmado. O caso fecha sozinho em até 1 minuto.`
          : `Presença de ${keep.firstName} confirmada. A empresa foi avisada e o caso fecha sozinho em até 1 minuto.`,
      );
      onClose();
    } catch (err) {
      const message =
        apiErrorOf(err).message ?? "Não foi possível confirmar a presença. Tente de novo.";
      if (!mounted.current) {
        toast.error(message);
        return;
      }
      setFormError(message);
    }
  }

  const closeIfIdle = () => {
    if (!confirm.isPending) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && closeIfIdle()}>
      <DialogContent role="dialog" aria-label={copy.title} className={DIALOG_FIT}>
        <DialogClose onClick={closeIfIdle} />
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
        </DialogHeader>

        <div
          data-testid="manter-freelancer-dialogo"
          className={`space-y-4 ${DIALOG_BODY}`}
        >
          <p className="text-xs text-[#737373]">
            {item.vacancy.title}
            {place ? ` · ${place}` : ""}
          </p>
          <p className="text-sm text-[#1d1d1b]">{copy.intro}</p>
          <div className="rounded-md bg-[#f7f7f7] p-3 text-xs text-[#1d1d1b]">
            <p className="font-semibold">O que acontece:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {copy.consequences.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          {!keep && (
            <p role="alert" className="text-sm text-red-600">
              Este caso já não pede essa decisão. Feche e veja a vaga.
            </p>
          )}
          {formError && (
            <p role="alert" className="text-sm text-red-600">
              {formError}
            </p>
          )}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            className="min-h-11 lg:min-h-0"
            onClick={closeIfIdle}
            disabled={confirm.isPending}
          >
            Voltar
          </Button>
          <Button
            variant="secondary"
            className="min-h-11 lg:min-h-0"
            onClick={submit}
            disabled={!keep || confirm.isPending}
          >
            {confirm.isPending && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            {copy.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
