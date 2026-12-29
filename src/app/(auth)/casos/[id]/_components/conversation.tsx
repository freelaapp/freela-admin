"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";

import { SupportRequestMessages } from "@/app/(auth)/fila-do-suporte/solicitacoes/_components/support-request-messages";
import { useNow } from "@/app/(auth)/fila-do-suporte/solicitacoes/_components/use-now";
import { useSupportRequest } from "@/modules/admin/application/use-support-requests";
import type { CaseChoiceView, CaseStageView } from "@/modules/admin/infrastructure/cases-api";

import { LINK_BUTTON } from "../../_components/case-states";

const LOADING = "Carregando as mensagens…";
const UNREADABLE = "Não conseguimos mostrar as mensagens. Abra em Solicitações.";

export interface Conversation {
  /** Quem vai ler a resposta; vem da própria conversa (empresa não é a "pessoa" do caso). */
  name: string | null;
  /** Sem as mensagens na tela não se responde: o motivo, ou nulo. */
  locked: string | null;
  /** "Abrir em Solicitações", no endereço que a API mandou; sem ele, nada. */
  link: React.ReactNode;
}

/** Trava a resposta quando a conversa não está na tela. A trava da API, se houver, vale antes. */
export function withThread(
  options: CaseChoiceView[],
  conversation: Conversation | undefined,
): CaseChoiceView[] {
  const reason = conversation?.locked;
  if (!reason) return options;
  return options.map((o) =>
    o.choice === "REQUEST_REPLY" && o.enabled
      ? { ...o, enabled: false, disabledReason: reason, disabledPath: null }
      : o,
  );
}

function RequestLink({ path }: { path: string | null }) {
  if (!path) return null;
  return (
    <Link href={path} target="_blank" rel="noopener" className={`${LINK_BUTTON} gap-1`}>
      Abrir em Solicitações
      <ExternalLink className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only"> (abre em outra aba)</span>
    </Link>
  );
}

/** Debaixo do campo da mensagem: foto só vai pela tela de Solicitações. */
export function PhotoHint({ conversation }: { conversation: Conversation | undefined }) {
  if (!conversation) return null;
  return (
    <div className="text-[#525252]">
      <p>Para mandar foto, responda em Solicitações.</p>
      {!conversation.locked && conversation.link}
    </div>
  );
}

/**
 * As mensagens antes da resposta. A pendência diz qual é a solicitação. Só com o que responder
 * aqui (`reading`): com as respostas travadas, a conversa é lida em Solicitações.
 */
export function ConversationThread({
  stage,
  reading,
  children,
}: {
  stage: CaseStageView;
  reading: boolean;
  children: (conversation: Conversation) => React.ReactNode;
}) {
  const signal = reading
    ? stage.signals.find((s) => s.source === "SUPPORT_REQUEST" && s.state === "OPEN")
    : undefined;
  const query = useSupportRequest(signal?.sourceId ?? "", !!signal);
  const now = useNow(30_000);
  const data = signal ? query.data : undefined;
  const path = signal?.today && signal.today.warning !== undefined ? signal.today.path : null;

  return (
    <>
      {data && (
        <SupportRequestMessages
          requestId={data.request.id}
          messages={data.messages}
          requesterName={data.requester.name}
          now={now}
        />
      )}
      {children({
        name: data?.requester.name?.trim() || null,
        locked: !signal || data ? null : query.isError ? UNREADABLE : LOADING,
        link: <RequestLink path={path} />,
      })}
    </>
  );
}
