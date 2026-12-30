"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import {
  filtersFromParams,
  filtersToQuery,
  isUnreadableCase,
  plural,
} from "@/modules/admin/application/cases-presentation";
import {
  BATCH_UNAVAILABLE,
  batchHref,
  batchKindOf,
  isBatchUnavailable,
  useCaseBatch,
  useCaseBatchOptions,
} from "@/modules/admin/application/use-case-batch";
import {
  BATCH_TALK_DAYS,
  type CaseBatchKind,
  type CaseBatchOptions,
} from "@/modules/admin/infrastructure/case-batch-api";
import type { CaseFilters } from "@/modules/admin/infrastructure/cases-api";
import { useAuth } from "@/modules/auth/application/use-auth";
import { cn } from "@/lib/utils";

import { CasesError, CasesSkeleton, FOCUS, LINK_BUTTON, Notice } from "../_components/case-states";
import { BatchConfirm } from "./_components/batch-confirm";
import { BatchList, BatchResult } from "./_components/batch-list";

/** A API corta estes dos dois lotes: sem dizer, a lista vazia pareceria "não há nenhum". */
const LEFT_OUT =
  "Ficam de fora os casos que estão com outra pessoa e os que têm outra pendência aberta, como presença, dinheiro ou contestação.";

const KINDS: Record<CaseBatchKind, { label: string; who: string; empty: string }> = {
  NO_CONTEST: {
    label: "Faltas que ninguém contestou",
    who: "Só entram faltas com o prazo de contestar já acabado, que ninguém decidiu e que não deixam a pessoa suspensa agora.",
    empty: "Nenhuma falta sem contestação para resolver em lote.",
  },
  TALK_WAITED: {
    label: "Suspensos esperando conversa",
    who: `Só entram suspensões feitas pelo sistema: as que já cumpriram a data e as do 1º turno, que não têm data, depois de ${BATCH_TALK_DAYS} dias. Quem ainda tem falta a decidir também entra: por isso o número pode ser maior que o de “Suspenso, falta conversar”.`,
    empty: "Nenhum suspenso esperando conversa para resolver em lote.",
  },
};

/** Resolver vários casos de Punição de uma vez. Suspender, anular e contestação são um a um. */
export default function CaseBatchPage() {
  const searchParams = useSearchParams();
  const fromUrl = batchKindOf(searchParams.get("tipo"));
  // Mexer nos filtros da lista, ao lado, tira o `tipo` do endereço: o lote aberto continua o mesmo.
  const [kind, setKind] = useState<CaseBatchKind>(fromUrl ?? "NO_CONTEST");
  if (fromUrl && fromUrl !== kind) setKind(fromUrl);
  return <BatchScreen key={kind} kind={kind} filters={filtersFromParams(searchParams)} />;
}

function BatchScreen({ kind, filters }: { kind: CaseBatchKind; filters: CaseFilters }) {
  const allowed = useAuth().hasPermission("FREELANCERS");
  const query = useCaseBatchOptions(kind, allowed);
  const batch = useCaseBatch(kind);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);

  let content;
  if (batch.run) {
    content = (
      <BatchResult
        run={batch.run}
        onRetry={batch.retry}
        onReload={() => {
          batch.clear();
          void query.refetch();
          title.current?.focus();
        }}
      />
    );
  } else if (!allowed || isBatchUnavailable(query.error)) {
    content = (
      <div className="space-y-2">
        <p className="font-medium">{BATCH_UNAVAILABLE}</p>
        <Link href="/casos" className={LINK_BUTTON}>
          Voltar para Casos
        </Link>
      </div>
    );
  } else if (query.isFetching) {
    content = <CasesSkeleton />;
  } else if (query.isPaused || !query.data || query.isError) {
    let text = "Não conseguimos carregar a lista.";
    // Sem internet a releitura fica em pausa, com a lista velha no lugar. Quando volta, anda sozinha.
    if (query.isPaused) text = `Você está sem internet. ${text}`;
    else if (isUnreadableCase(query.error)) {
      text = "Não conseguimos ler a lista. Avise quem cuida do sistema.";
    }
    content = <CasesError text={text} onRetry={() => void query.refetch()} />;
  } else {
    content = <BatchForm kind={kind} options={query.data} onSubmit={batch.start} />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 break-words p-4 text-sm text-[#1d1d1b]">
      <Link href={`/casos${filtersToQuery(filters)}`} className={`${LINK_BUTTON} gap-1 xl:hidden`}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Voltar para a lista
      </Link>
      <h1 ref={title} tabIndex={-1} className={`rounded text-xl font-bold ${FOCUS}`}>
        Resolver vários de uma vez
      </h1>
      {/* Trocar de lote para o envio: enquanto manda, não se oferece. */}
      {allowed && !batch.run?.sending && (
        <nav aria-label="O que resolver" className="flex flex-wrap gap-x-4">
          {(Object.keys(KINDS) as CaseBatchKind[]).map((value) => (
            <Link
              key={value}
              href={batchHref(value, filters)}
              aria-current={value === kind ? "page" : undefined}
              className={cn(LINK_BUTTON, value === kind && "font-bold no-underline")}
            >
              {KINDS[value].label}
            </Link>
          ))}
        </nav>
      )}
      {content}
    </div>
  );
}

interface BatchFormProps {
  kind: CaseBatchKind;
  options: CaseBatchOptions;
  onSubmit: ReturnType<typeof useCaseBatch>["start"];
}

function BatchForm({ kind, options, onSubmit }: BatchFormProps) {
  const { items, total, hasMore, unreadable, choices } = options;
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const chosen = items.filter((i) => marked.has(i.signalId));
  return (
    <>
      <p className="text-[#525252]">{`${KINDS[kind].who} ${LEFT_OUT}`}</p>
      {unreadable > 0 && (
        <Notice>
          {plural(unreadable, "caso não pôde ser mostrado", "casos não puderam ser mostrados")}. Se
          continuar, avise quem cuida do sistema.
        </Notice>
      )}
      {items.length === 0 ? (
        unreadable === 0 && <p className="font-medium">{KINDS[kind].empty}</p>
      ) : (
        <>
          <BatchList
            items={items}
            total={total}
            hasMore={hasMore}
            marked={marked}
            onChange={setMarked}
          />
          <BatchConfirm
            choices={choices}
            items={chosen}
            onSubmit={(choice, note) => onSubmit(choice, note, chosen)}
          />
        </>
      )}
    </>
  );
}
