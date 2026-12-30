"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Inbox } from "lucide-react";

import { WhenQueryClient } from "@/components/shared/when-query-client";
import { isCasesUnavailable } from "@/modules/admin/application/cases-presentation";
import { replacedScreenOf } from "@/modules/admin/application/replaced-screens";
import { useCaseCounts } from "@/modules/admin/application/use-cases";
import { useAuth } from "@/modules/auth/application/use-auth";
import { CASES_PERMISSIONS } from "@/modules/auth/domain/permissions";
import { cn } from "@/lib/utils";

/**
 * "Casos" no menu e no topo. Os dois só aparecem depois da primeira resposta boa da API; erro de rede
 * depois disso não esconde, e o 404 (Central desligada) esconde. O menu antigo e a faixa de volta
 * seguem a mesma resposta: nulo é "a Central não está respondendo".
 */
export function useToDo(): { toDo: number; how: string } | null {
  const { hasPermission } = useAuth();
  const query = useCaseCounts(CASES_PERMISSIONS.some((p) => hasPermission(p)));
  if (!query.data || isCasesUnavailable(query.error)) return null;
  return { toDo: query.data.toDo, how: query.data.howItCounts };
}

function Pill({ count, how, className }: { count: number; how: string; className: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      title={how}
      className={cn(
        "min-w-6 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums",
        className,
      )}
    >
      {count}
    </span>
  );
}

/** Um dos cinco itens que viraram Casos: fica no menu enquanto "Casos" não aparece. */
export function ReplacedByCases({ children }: { children: ReactNode }) {
  return (
    <WhenQueryClient fallback={children}>
      <WithoutCases>{children}</WithoutCases>
    </WhenQueryClient>
  );
}

function WithoutCases({ children }: { children: ReactNode }) {
  return useToDo() ? null : <>{children}</>;
}

export function CasesNavItem({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate: () => void;
}) {
  const data = useToDo();
  if (!data) return null;
  // Diferente dos outros itens, fica aceso também dentro de um caso e nas telas que ele substituiu.
  const active =
    pathname === "/casos" || pathname.startsWith("/casos/") || replacedScreenOf(pathname) !== null;
  return (
    <Link
      href="/casos"
      onClick={onNavigate}
      className={cn(
        "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150",
        active ? "bg-[#eca826] text-[#1d1d1b]" : "text-[#d4d4d4] hover:bg-[#2e2e2e] hover:text-white",
      )}
    >
      <Inbox className="w-5 h-5 shrink-0" aria-hidden="true" />
      Casos
      <Pill
        count={data.toDo}
        how={data.how}
        className={cn("ml-auto", active ? "bg-[#1d1d1b] text-white" : "bg-[#eca826] text-[#1d1d1b]")}
      />
      {data.toDo > 0 && <span className="sr-only">{`, ${data.toDo} para resolver`}</span>}
    </Link>
  );
}

export function CasesShortcut() {
  const data = useToDo();
  if (!data) return null;
  return (
    <Link
      href="/casos"
      aria-label={data.toDo > 0 ? `Casos, ${data.toDo} para resolver` : "Casos"}
      className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-[#1d1d1b] hover:bg-[#f7f7f7] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#8a5300]"
    >
      <Inbox className="w-5 h-5" aria-hidden="true" />
      <Pill count={data.toDo} how={data.how} className="bg-[#eca826] text-[#1d1d1b]" />
    </Link>
  );
}
