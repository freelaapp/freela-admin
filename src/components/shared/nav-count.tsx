"use client";

import { usePendingCounts } from "@/modules/admin/application/use-pending-counts";
import type { PendingCounts } from "@/modules/admin/infrastructure/pending-counts-api";
import { cn } from "@/lib/utils";

export type NavCountPath =
  | "/fila-do-suporte"
  | "/verificacao-servicos"
  | "/ocorrencias"
  | "/suspensoes"
  | "/contestacoes"
  | "/fila-do-suporte/solicitacoes"
  | "/financeiro";

const FIELD: Record<NavCountPath, keyof PendingCounts> = {
  "/fila-do-suporte": "supportQueue",
  "/verificacao-servicos": "attendance",
  "/ocorrencias": "occurrences",
  "/suspensoes": "suspensions",
  "/contestacoes": "companyContests",
  "/fila-do-suporte/solicitacoes": "supportRequests",
  "/financeiro": "finance",
};

export const hasNavCount = (path: string): path is NavCountPath => path in FIELD;

/**
 * A bolinha com o número. O número é escondido do leitor de tela, que ouve a frase inteira
 * ("22 pendências" e o que elas são). Zero não desenha nada.
 */
export function CountPill({
  count,
  label,
  active,
  className,
}: {
  count: number;
  label?: string;
  active: boolean;
  className?: string;
}) {
  if (count <= 0) return null;
  const words = `${count} ${count === 1 ? "pendência" : "pendências"}`;
  return (
    <>
      <span
        aria-hidden="true"
        title={label}
        className={cn(
          "min-w-6 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums",
          active ? "bg-[#1d1d1b] text-white" : "bg-[#eca826] text-[#1d1d1b]",
          className,
        )}
      >
        {count}
      </span>
      <span className="sr-only">{`, ${words}. ${label ?? ""}`.trimEnd()}</span>
    </>
  );
}

/** O número de um item do menu. `null`, erro, carregando ou zero: nenhum número. */
export function NavCount({ path, active }: { path: NavCountPath; active: boolean }) {
  const query = usePendingCounts(true);
  const value = query.isError ? null : query.data?.[FIELD[path]];
  if (!value) return null;
  return <CountPill count={value.count} label={value.label} active={active} className="ml-auto" />;
}
