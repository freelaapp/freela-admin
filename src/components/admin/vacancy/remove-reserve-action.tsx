"use client";

import { useId, useState } from "react";
import { Loader2, UserMinus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SupportAuthorizationDialog } from "@/app/(auth)/fila-do-suporte/_components/support-authorization-dialog";
import { getAxiosErrorMessage } from "@/modules/admin/application/use-admin-cancel-vacancy";
import { useReplaceReserves, useVacancyReserves } from "@/modules/admin/application/use-vacancy-reserves";
import { mesmoPlano, planoTirarSuplente } from "@/modules/admin/application/remove-reserve";
import { getVacancyReserves, type VacancyReservesView } from "@/modules/admin/infrastructure/admin-api";
import { apiErrorOf } from "@/modules/admin/infrastructure/api-error";
import { ReserveAutoSwapNotice } from "./reserve-auto-swap-notice";

/** F2.1: com a chave da F2 ligada, a API pede quem da empresa autorizou (mesmo código da seção). */
const AUTORIZACAO_EXIGIDA = "SUPPORT_AUTHORIZATION_REQUIRED";

const LISTA_MUDOU = "A lista de suplentes mudou agora há pouco. Confira e tente de novo.";

/**
 * "Desvincular suplente" à vista na linha de cada suplente do bloco "Quem vai trabalhar" (03/12;
 * o do titular é o "Desvincular da vaga"). Tira a pessoa da lista de suplentes pela troca da lista
 * (`planoTirarSuplente`), com um diálogo que diz o que acontece. Sem a lista carregada ou com a
 * pessoa fora dela, nada aparece; com a lista travada (chamada aberta, prazo), o botão fica
 * apagado com o porquê.
 */
export function RemoveReserveAction({
  vacancyId,
  candidacyId,
  nome,
}: {
  vacancyId: string;
  candidacyId: string;
  nome: string;
}) {
  const motivoId = useId();
  const tituloId = useId();
  const queryClient = useQueryClient();
  const { data: view } = useVacancyReserves(vacancyId);
  const trocar = useReplaceReserves(vacancyId);
  const [aberto, setAberto] = useState(false);
  const [conferindo, setConferindo] = useState(false);
  const [autorizando, setAutorizando] = useState<{
    ids: string[];
    ficam: string[];
    tambemSaem: string[];
  } | null>(null);

  if (!view) return null;
  const plano = planoTirarSuplente(view, candidacyId, nome);
  if (plano.tipo === "fora") return null;
  const apagado = plano.tipo === "travada";
  const ocupado = conferindo || trocar.isPending;
  const ficam = plano.tipo === "tirar" ? plano.ficam : [];
  const tambemSaem = plano.tipo === "tirar" ? plano.tambemSaem : [];
  const titularNome = view.principal?.name?.trim() || null;
  const chave = ["admin", "vacancy-reserves", vacancyId];

  const recarregar = () => void queryClient.invalidateQueries({ queryKey: chave });

  /**
   * Relê a lista direto da API (não pela query: uma falha aqui não pode apagar a seção) e guarda
   * a resposta no cache, para a tela mostrar a lista de agora.
   */
  async function reler(): Promise<VacancyReservesView> {
    const agora = await getVacancyReserves(vacancyId);
    queryClient.setQueryData(chave, agora);
    return agora;
  }

  function tirado() {
    toast.success(`${nome} saiu da lista de suplentes.`);
    setAberto(false);
  }

  async function confirmar() {
    if (plano.tipo !== "tirar" || ocupado) return;
    setConferindo(true);
    try {
      // O PUT do suporte não confere a versão da lista: relê agora e só manda se ainda for a
      // lista que o diálogo mostrou.
      let agora: VacancyReservesView;
      try {
        agora = await reler();
      } catch (e) {
        toast.error(getAxiosErrorMessage(e, "Não foi possível conferir a lista de suplentes."));
        return;
      }
      const novo = planoTirarSuplente(agora, candidacyId, nome);
      if (novo.tipo !== "tirar") {
        toast.info(novo.mensagem);
        setAberto(false);
        return;
      }
      if (!mesmoPlano(novo, plano)) {
        toast.info(LISTA_MUDOU);
        setAberto(false);
        return;
      }
      try {
        await trocar.mutateAsync(novo.ids);
        tirado();
      } catch (e) {
        const api = apiErrorOf(e);
        if (api.status === 422 && api.code === AUTORIZACAO_EXIGIDA) {
          // F2.1: nada foi gravado; o diálogo reenvia a mesma lista com quem autorizou.
          setAberto(false);
          setAutorizando({ ids: novo.ids, ficam: novo.ficam, tambemSaem: novo.tambemSaem });
          return;
        }
        recarregar();
        // O diálogo fecha em qualquer erro: a lista relida pode já ser outra.
        setAberto(false);
        // A API confere de novo quem FICA na lista: o erro pode ser do outro suplente.
        const outroId = (api.extra.details as { candidacyId?: unknown } | undefined)?.candidacyId;
        const outro =
          typeof outroId === "string" && outroId !== candidacyId
            ? novo.ficam[novo.ids.indexOf(outroId)]
            : undefined;
        if (outro) {
          toast.error(
            `Não deu para tirar ${nome}: ${outro}, que continuaria na lista, não pode mais ser suplente (${api.message ?? "a API recusou"}). Na seção Suplentes, use "Mudar suplentes no lugar da empresa".`,
          );
          return;
        }
        toast.error(getAxiosErrorMessage(e, "Não foi possível tirar da lista de suplentes."));
      }
    } finally {
      setConferindo(false);
    }
  }

  const listaQueFica = (nomes: string[]) =>
    nomes.length > 0
      ? `Fica na lista: ${nomes.map((n, i) => `${i + 1} ${n}`).join(" · ")}.`
      : "Agora a vaga fica sem suplente.";
  const saemJunto = (nomes: string[]) =>
    `Também sai da lista: ${nomes.join(", ")}. ${
      nomes.length === 1 ? "É suplente" : "São suplentes"
    } de outra vaga igual a esta (mesma empresa, função e horário), e a lista de suplentes é uma só para essas vagas.`;

  return (
    <>
      <div className="mt-2 flex max-w-full flex-col items-start gap-1">
        <button
          type="button"
          onClick={() => setAberto(true)}
          disabled={apagado}
          aria-label={`Desvincular suplente: ${nome}`}
          aria-describedby={apagado ? motivoId : undefined}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:border-[#e5e5e5] disabled:text-[#a3a3a3] disabled:hover:bg-white sm:min-h-9"
        >
          <UserMinus className="h-3.5 w-3.5" aria-hidden />
          Desvincular suplente
        </button>
        {apagado ? (
          <p id={motivoId} className="text-xs text-[#525252]">
            {plano.mensagem}
          </p>
        ) : null}
      </div>

      <Dialog open={aberto} onOpenChange={(open) => !open && !ocupado && setAberto(false)}>
        <DialogContent
          role="dialog"
          aria-modal="true"
          aria-labelledby={tituloId}
          className="max-h-[90dvh] overflow-y-auto"
        >
          <DialogClose onClick={() => !ocupado && setAberto(false)} />
          <DialogHeader>
            <DialogTitle id={tituloId}>
              {/* pr-8: o X de fechar fica no canto; nome comprido quebra em vez de passar por baixo. */}
              <span className="block pr-8 break-words">{`Tirar ${nome} da lista de suplentes?`}</span>
            </DialogTitle>
            <DialogDescription>
              Tira só da lista de suplentes. A candidatura continua na vaga.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-md bg-[#f7f7f7] p-3 text-xs text-[#1d1d1b]">
              <p className="font-semibold">Ao confirmar:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>{`${nome} deixa de ser suplente desta vaga (e das vagas iguais a esta, se também estiver nelas).`}</li>
                {titularNome ? <li>{`${titularNome} continua como titular.`}</li> : null}
                <li>{listaQueFica(ficam)}</li>
                {view.autoFill ? (
                  <li>
                    Com a vaga paga, o sistema tenta pôr o próximo candidato na lista sozinho; se
                    conseguir, a empresa recebe o aviso.
                  </li>
                ) : null}
                <li>{`Se ${nome} já sabia que era suplente, recebe uma mensagem dizendo que saiu da lista.`}</li>
                <li>Fica registrado que foi o suporte.</li>
              </ul>
            </div>
            {tambemSaem.length > 0 ? (
              <p
                role="note"
                data-testid="suplentes-saem-junto"
                className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
              >
                {saemJunto(tambemSaem)}
              </p>
            ) : null}
            {ficam.length > 0 ? (
              <ReserveAutoSwapNotice approvalActive={view.approvalRequests !== undefined} />
            ) : null}
          </div>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              className="min-h-11 border-[#e5e5e5] text-[#737373] hover:bg-[#f7f7f7] sm:min-h-0"
              onClick={() => setAberto(false)}
              disabled={ocupado}
            >
              Voltar
            </Button>
            <Button
              className="min-h-11 bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 sm:min-h-0"
              onClick={confirmar}
              disabled={ocupado}
            >
              {ocupado ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                  Tirando...
                </>
              ) : (
                "Tirar da lista"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {autorizando ? (
        <SupportAuthorizationDialog
          vacancyId={vacancyId}
          title={`Tirar ${nome} da lista de suplentes em nome da empresa?`}
          facts={[
            `${nome} deixa de ser suplente desta vaga.`,
            listaQueFica(autorizando.ficam),
            ...(autorizando.tambemSaem.length > 0 ? [saemJunto(autorizando.tambemSaem)] : []),
          ]}
          done="lista guardada"
          confirmLabel="Tirar da lista"
          onConfirm={async (authorization) => {
            // O preenchimento da autorização leva tempo: relê e só reenvia a mesma lista.
            const novo = planoTirarSuplente(await reler(), candidacyId, nome);
            if (novo.tipo !== "tirar") {
              toast.info(novo.mensagem);
              return;
            }
            if (!mesmoPlano(novo, autorizando)) {
              toast.info(LISTA_MUDOU);
              return;
            }
            await trocar.mutateAsync({ candidacyIds: novo.ids, authorization });
            toast.success(`${nome} saiu da lista de suplentes.`);
          }}
          onClose={() => setAutorizando(null)}
        />
      ) : null}
    </>
  );
}
