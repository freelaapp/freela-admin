"use client";

import { useRef, useState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUndoAutoStart } from "@/modules/admin/application/use-undo-auto-start";
import {
  desfazerConfirmacao,
  desfazerErro,
  desfazerResultado,
  type OpsContext,
} from "@/modules/admin/application/vacancy-operations-presentation";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";

/**
 * "Desfazer início automático" no passo "Iniciou" do Titular (residual API-6; API `fbd1c873`,
 * `POST /v1/bars-restaurants/admin/vacancies/:id/auto-start/undo`, permissão JOBS). Para quando a
 * empresa liga dizendo que a pessoa não está lá (ela abriu o app na porta e foi embora) e não usa o
 * "Não está aqui" do site ou do app. O mesmo caminho do "Não está aqui": o serviço volta a agendado
 * e segue o "Não chegou" de hoje.
 *
 * Quem decide se o botão aparece é o painel (`podeDesfazerInicioAutomatico` + a vaga que a página
 * manda só com JOBS). Aqui: a confirmação, a chamada, o aviso do que aconteceu e os erros. A rota
 * que não serve (chave desligada ou API de antes) tira o botão e deixa a explicação no lugar.
 */
export function UndoAutoStartAction({ vacancyId, ctx }: { vacancyId: string; ctx: OpsContext }) {
  const mutation = useUndoAutoStart(vacancyId);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [indisponivel, setIndisponivel] = useState<string | null>(null);
  // Trava síncrona: dois cliques no mesmo tick passam antes de `isPending` virar true.
  const inFlight = useRef(false);
  const busy = mutation.isPending;
  const tituloId = `desfazer-inicio-${vacancyId}`;

  if (indisponivel) {
    return (
      <span role="status" className="text-xs text-[#737373]">
        {indisponivel}
      </span>
    );
  }

  const fechar = () => {
    if (busy) return;
    setAberto(false);
    setErro(null);
  };

  const confirmar = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setErro(null);
    try {
      const result = await mutation.mutateAsync();
      toast.success(desfazerResultado(ctx.nome, result, new Date(), ctx.tzShiftMinutes));
      setAberto(false);
    } catch (err) {
      const e = desfazerErro(apiErrorOf(err));
      if (e.tentarDeNovo) {
        setErro(e.text);
        return;
      }
      setAberto(false);
      if (e.indisponivel) setIndisponivel(e.text);
      else toast.error(e.text);
    } finally {
      inFlight.current = false;
    }
  };

  const texto = desfazerConfirmacao(ctx);

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-red-200 bg-white px-2.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 sm:min-h-8"
      >
        <Undo2 className="h-3 w-3" aria-hidden />
        Desfazer início automático
      </button>
      {aberto ? (
        <Dialog open onOpenChange={(next) => !next && fechar()} className="max-w-lg">
          <DialogContent role="alertdialog" aria-modal="true" aria-labelledby={tituloId} className="p-4 sm:p-6">
            <DialogHeader>
              <DialogTitle id={tituloId}>{texto.titulo}</DialogTitle>
              <DialogDescription>{texto.prova}</DialogDescription>
            </DialogHeader>
            <div className="max-h-[55vh] space-y-3 overflow-y-auto text-sm text-[#1d1d1b]">
              <div>
                <p className="mb-1 font-medium">Ao confirmar:</p>
                <ul className="list-disc space-y-1 pl-5">
                  {texto.consequencias.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
              <p className="text-xs text-[#737373]">Fica registrado que o suporte desfez (o seu usuário).</p>
              {erro ? (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {erro}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={fechar} disabled={busy}>
                Voltar
              </Button>
              <Button type="button" variant="destructive" onClick={() => void confirmar()} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {busy ? "Desfazendo…" : "Confirmar: desfazer o início"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
