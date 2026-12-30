"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useSupportRequestsEnabled } from "@/modules/admin/application/use-support-requests";
import {
  GROUP_LABELS,
  casesLabel,
  momentLabel,
  plural,
  type CaseProblem,
} from "@/modules/admin/application/cases-presentation";
import type {
  CaseGroup,
  CaseSourceHealth,
  CaseTab,
} from "@/modules/admin/infrastructure/cases-api";
import { useAuth } from "@/modules/auth/application/use-auth";
import type { AdminPermission } from "@/modules/auth/domain/permissions";
import { cn } from "@/lib/utils";

/** Foco que se vê sobre branco e alvo de 44 px no toque, nas telas da aba Casos. */
export const FOCUS =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#8a5300] focus-visible:ring-0";
/** Botão desligado que se lê: ele costuma dizer o que falta. */
const DISABLED = "disabled:bg-[#e5e5e5] disabled:text-[#404040] disabled:opacity-100";
export const TOUCH = `min-h-11 lg:min-h-9 ${FOCUS} ${DISABLED}`;
export const LINK_BUTTON = `inline-flex items-center font-medium underline underline-offset-2 ${TOUCH}`;

export function CasesSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Carregando os casos" className="space-y-3 p-4">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="space-y-2 rounded-lg bg-[#f7f7f7] p-3">
          <div className="h-4 w-3/4 animate-pulse rounded bg-[#e5e5e5] motion-reduce:animate-none" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-[#e5e5e5] motion-reduce:animate-none" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-[#e5e5e5] motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

interface EmptyProps {
  tab: CaseTab;
  legacyView: boolean;
  search: string;
  /** Filtro do quadro de filtros: o assunto e a pergunta têm o aviso deles. */
  filtered: boolean;
  group: CaseGroup | null;
  /** Falso só num link para um assunto que não é da área desta pessoa. */
  seesGroup: boolean;
  inTopic: boolean;
  watching: number;
  legacy: number;
  onClearSearch: () => void;
  onClearFilters: () => void;
  onSeeAll: () => void;
  onSeeGroup: () => void;
  onSeeWatching: () => void;
  onSeeLegacy: () => void;
}

const EMPTY_TAB: Record<Exclude<CaseTab, "TO_DO">, string> = {
  WAITING: "Ninguém está devendo resposta.",
  WATCHING: "O sistema não está cuidando de nenhum caso agora.",
  CLOSED: "Nenhum caso resolvido ainda.",
};

export function CasesEmpty(props: EmptyProps) {
  const action = (label: string, onClick: () => void) => (
    <button type="button" className={LINK_BUTTON} onClick={onClick}>
      {label}
    </button>
  );
  let content;
  if (props.search) {
    content = (
      <>
        <p className="font-medium">{`Não achamos ninguém com "${props.search}".`}</p>
        <p>Confira o nome ou busque pelo telefone.</p>
        {action("Limpar busca", props.onClearSearch)}
      </>
    );
  } else if (props.filtered) {
    content = (
      <>
        <p className="font-medium">Nenhum caso com esses filtros.</p>
        {action("Limpar filtros", props.onClearFilters)}
      </>
    );
  } else if (props.group && props.seesGroup && props.inTopic) {
    content = (
      <>
        <p className="font-medium">Nenhum caso nesta pergunta.</p>
        {action(`Ver tudo de ${GROUP_LABELS[props.group]}`, props.onSeeGroup)}
      </>
    );
  } else if (props.group) {
    const subject = GROUP_LABELS[props.group];
    let text = `Nenhum caso em ${subject} nesta situação.`;
    if (!props.seesGroup) text = `Você não tem acesso aos casos de ${subject}.`;
    else if (props.tab === "TO_DO" && !props.legacyView) text = `Nada para resolver em ${subject}.`;
    content = (
      <>
        <p className="font-medium">{text}</p>
        {action("Ver todos os casos", props.onSeeAll)}
      </>
    );
  } else if (props.legacyView) {
    content = <p className="font-medium">Nenhum caso antigo.</p>;
  } else if (props.tab !== "TO_DO") {
    content = <p className="font-medium">{EMPTY_TAB[props.tab]}</p>;
  } else {
    content = (
      <>
        <p className="font-medium">Nada para resolver agora.</p>
        {props.watching > 0 && (
          <p>
            O sistema está cuidando de {casesLabel(props.watching)}.{" "}
            {action("Ver o que ele está fazendo", props.onSeeWatching)}
          </p>
        )}
        {props.legacy > 0 && (
          <p>
            Há {plural(props.legacy, "caso antigo", "casos antigos")}.{" "}
            {action("Ver os antigos", props.onSeeLegacy)}
          </p>
        )}
      </>
    );
  }
  return <div className="space-y-2 p-4 text-sm text-[#1d1d1b]">{content}</div>;
}

export function CasesError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-3 p-4 text-sm text-[#1d1d1b]">
      <p>{text}</p>
      <Button variant="secondary" className={TOUCH} onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}

interface TodayScreen {
  label: string;
  path: string;
  permission: AdminPermission;
  /** As fontes da Central que se decidem nela (`today-screens.ts` da API). */
  sources: string[];
}

const TODAY_SCREENS: TodayScreen[] = [
  {
    label: "Fila do suporte",
    path: "/fila-do-suporte",
    permission: "JOBS",
    sources: ["QUEUE_STAFFING", "QUEUE_PRESENCE"],
  },
  {
    label: "Verificação de serviços",
    path: "/verificacao-servicos",
    permission: "JOBS",
    sources: ["ATTENDANCE_FLOW"],
  },
  {
    label: "Ocorrências",
    path: "/ocorrencias",
    permission: "FREELANCERS",
    sources: ["OCCURRENCE", "PENALTY_CONTEST"],
  },
  {
    label: "Suspensões",
    path: "/suspensoes",
    permission: "FREELANCERS",
    sources: ["SUSPENSION_TALK"],
  },
  {
    label: "Contestações",
    path: "/contestacoes",
    permission: "JOBS",
    sources: ["COMPANY_CONTEST"],
  },
  {
    label: "Solicitações",
    path: "/fila-do-suporte/solicitacoes",
    permission: "JOBS",
    sources: ["SUPPORT_REQUEST"],
  },
  {
    label: "Financeiro",
    path: "/financeiro",
    permission: "FINANCE",
    sources: ["WITHDRAWAL", "FISCAL_NOTE", "REFUND_PENDING"],
  },
];

/** As telas de hoje que esta pessoa abre. */
function useTodayScreens(): TodayScreen[] {
  const { hasPermission } = useAuth();
  // "Solicitações" tem chave própria na API: sem ela, o menu também não mostra.
  const { enabled: requests } = useSupportRequestsEnabled(hasPermission("JOBS"));
  return TODAY_SCREENS.filter(
    (s) =>
      hasPermission(s.permission) && (s.path !== "/fila-do-suporte/solicitacoes" || requests),
  );
}

/** O caminho sem a Central. Com ela no menu, as telas de antes não estão mais lá. */
export function TodayScreens() {
  return (
    <ul aria-label="Telas de hoje" className="text-sm">
      {useTodayScreens().map((s) => (
        <li key={s.path}>
          <Link href={s.path} className={LINK_BUTTON}>
            {s.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function CasesUnavailable() {
  return (
    <div className="space-y-3 text-[#1d1d1b]">
      <h1 className="text-2xl font-bold">Casos</h1>
      <p className="font-medium">A aba Casos ainda não está ligada.</p>
      <p className="text-sm">Por enquanto, use as telas de hoje:</p>
      <TodayScreens />
    </div>
  );
}

/** A frase que a API de antes punha em cada aviso: com duas fontes paradas, uma desmentia a outra. */
const REST_IS_FINE = " O resto da lista está certo.";
const ownText = (source: CaseSourceHealth) => (source.label ?? "").replace(REST_IS_FINE, "");

/**
 * Fonte atrasada. Uma só: o aviso dela. Mais de uma: um aviso só, e o que parou fica recolhido.
 * `inCase` = dentro do caso, onde só vêm as fontes dele.
 */
export function SourceNotices({
  sources,
  now,
  inCase = false,
}: {
  sources: CaseSourceHealth[];
  now: Date;
  inCase?: boolean;
}) {
  const stopped = sources.filter((s) => s.label);
  if (stopped.length === 0) return null;
  if (stopped.length === 1) {
    return (
      <Notice>
        {ownText(stopped[0])}
        {inCase ? " Pode faltar alguma coisa neste caso." : REST_IS_FINE}{" "}
        <SourceLink source={stopped[0]} />
      </Notice>
    );
  }
  const times = stopped.map((s) => s.lastOkAt);
  const since = times.every((at) => at !== null) ? [...times].sort()[0] : null;
  return (
    <Notice>
      <p>
        {inCase ? "Este caso está parado" : "A lista está parada"}
        {since && ` desde ${momentLabel(since, now)}`}.{" "}
        {inCase ? "Pode faltar alguma coisa aqui." : "Pode faltar caso novo."}
      </p>
      <details>
        <summary className={cn("cursor-pointer py-3 lg:py-1", FOCUS)}>Ver o que parou</summary>
        <ul className="space-y-1">
          {stopped.map((s) => (
            <li key={s.source}>
              {ownText(s)} <SourceLink source={s} />
            </li>
          ))}
        </ul>
      </details>
    </Notice>
  );
}

/** O que falta aqui está na tela dona da fonte. Fonte sem tela fica só com o aviso. */
function SourceLink({ source }: { source: CaseSourceHealth }) {
  const screen = useTodayScreens().find((s) => s.sources.includes(source.source));
  return screen ? (
    <Link href={screen.path} className={LINK_BUTTON}>
      Abrir {screen.label}
    </Link>
  ) : null;
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 border-b border-[#e5e5e5] bg-[#fffbeb] px-4 py-2 text-sm text-[#1d1d1b]">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

/** A frase do erro, no lugar onde a pessoa clicou. */
export function ProblemNotice({
  problem,
  onReload,
}: {
  problem: CaseProblem | null;
  onReload: () => void;
}) {
  if (!problem) return null;
  return (
    <p role="alert" className="text-sm text-[#b91c1c]">
      {problem.text}{" "}
      {problem.actions.includes("reload") && (
        <button type="button" className={LINK_BUTTON} onClick={onReload}>
          {problem.unknown ? "Atualizar o caso" : "Ver como ficou"}
        </button>
      )}
    </p>
  );
}

/** O erro da decisão, com o que dá para fazer. `onRetry`/`onReload` só aparecem se o erro pedir. */
export function DecisionProblem({
  problem,
  onRetry,
  onReload,
  nextHref,
  listHref,
}: {
  problem: CaseProblem;
  onRetry: () => void;
  onReload: () => void;
  nextHref: string | null;
  listHref: string;
}) {
  const has = (action: CaseProblem["actions"][number]) => problem.actions.includes(action);
  const button = (label: string, onClick: () => void) => (
    <button type="button" className={LINK_BUTTON} onClick={onClick}>
      {label}
    </button>
  );
  const link = (label: string, href: string) => (
    <Link href={href} className={LINK_BUTTON}>
      {label}
    </Link>
  );
  return (
    <div role="alert" className="space-y-1 text-sm text-[#b91c1c]">
      <p>{problem.text}</p>
      <div className="flex flex-wrap gap-x-4">
        {has("retry") && button("Tentar de novo", onRetry)}
        {has("reload") &&
          button(
            problem.code === "CASE_AMOUNT_CHANGED" ? "Ver o valor novo" : "Ver como ficou",
            onReload,
          )}
        {has("next") && nextHref && link("Próximo caso", nextHref)}
        {has("list") && link("Voltar para a lista", listHref)}
      </div>
    </div>
  );
}
