"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAreaGuard } from "@/modules/auth/application/use-area-guard";
import { useSupportRequest } from "@/modules/admin/application/use-support-requests";
import {
  assignedLabel,
  isSupportRequestNotFound,
  isSupportRequestsDisabled,
  momentLabel,
  requesterKindLabel,
  requesterNameLabel,
  supportRequestStatusLabel,
  waitingLabel,
} from "@/modules/admin/application/support-requests-presentation";
import { RequesterPanel } from "../_components/requester-panel";
import { SupportRequestThread } from "../_components/support-request-thread";
import { useNow } from "../_components/use-now";

function BackLink() {
  return (
    <Link
      href="/fila-do-suporte/solicitacoes"
      className="mb-4 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-[#737373] hover:text-[#1d1d1b]"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Voltar para as solicitações
    </Link>
  );
}

/**
 * Uma solicitação (cartão 410d1ab9, fatia 1): a conversa com a caixa de resposta e o "Encerrar", e
 * ao lado o painel com os dados da pessoa e as vagas recentes dela (no pedido de empresa, fatia 3:
 * o bloco "Empresa" e as vagas que ela publicou). No celular é uma coluna só:
 * conversa, resposta e depois os dados. A conversa se atualiza sozinha a cada 15 s enquanto o pedido
 * não está encerrado. Pedido que não existe (404) e solicitações desligadas na API: mensagem
 * simples, sem tela de erro.
 */
export default function SolicitacaoPage() {
  const { isChecking, allowed } = useAreaGuard("JOBS");
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const detail = useSupportRequest(id, allowed);
  const now = useNow(30_000);

  if (isChecking || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#eca826]" />
      </div>
    );
  }

  if (detail.isError && isSupportRequestsDisabled(detail.error)) {
    return (
      <div>
        <BackLink />
        <p
          data-testid="support-requests-disabled"
          className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]"
        >
          As solicitações ainda não estão ligadas.
        </p>
      </div>
    );
  }

  if (detail.isError && isSupportRequestNotFound(detail.error)) {
    return (
      <div>
        <BackLink />
        <p
          data-testid="support-request-not-found"
          className="rounded-lg bg-[#f7f7f7] p-4 text-sm text-[#737373]"
        >
          Não encontramos esta solicitação.
        </p>
      </div>
    );
  }

  const data = detail.data;

  if (!data) {
    return (
      <div>
        <BackLink />
        {detail.isError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <p>
              Não foi possível carregar a solicitação. Confira a conexão e
              toque em Tentar de novo.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => detail.refetch()}
            >
              Tentar de novo
            </Button>
          </div>
        ) : (
          <div
            aria-busy="true"
            aria-label="Carregando a solicitação"
            className="grid gap-3"
          >
            <Skeleton className="h-10 w-2/3" data-testid="support-request-skeleton" />
            <Skeleton className="h-48 w-full" />
          </div>
        )}
      </div>
    );
  }

  const { request, requester } = data;
  const waiting = request.status === "OPEN" ? waitingLabel(request.waitingSince, now) : null;
  const assigned = assignedLabel(request);
  const openedAt = momentLabel(request.createdAt, now);

  return (
    <div>
      <BackLink />

      <header className="mb-4" data-testid="support-request-header">
        <h1
          className="break-words text-xl font-bold text-[#1d1d1b] sm:text-2xl"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {request.subject}
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#737373]">
          <span className="rounded bg-[#f7f7f7] px-2 py-0.5 text-xs font-semibold text-[#1d1d1b]">
            {supportRequestStatusLabel(request.status)}
          </span>
          <span>
            {requesterNameLabel(requester.name)} ·{" "}
            {requesterKindLabel(request.requesterRole, data.company?.name ?? request.companyName)}
          </span>
          {openedAt && <span>Aberta {openedAt}</span>}
          {waiting && <span className="font-semibold text-[#8a5a00]">{waiting}</span>}
          {assigned && <span className="font-semibold text-[#1d1d1b]">{assigned}</span>}
        </p>
      </header>

      {detail.isError && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-[#eca826]/50 bg-[#fffaf0] p-3 text-sm text-[#1d1d1b]"
        >
          Não foi possível atualizar a conversa agora. O que está na tela pode estar atrasado.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <SupportRequestThread key={request.id} detail={data} now={now} />
        <RequesterPanel
          requester={requester}
          requesterRole={request.requesterRole}
          company={data.company}
        />
      </div>
    </div>
  );
}
