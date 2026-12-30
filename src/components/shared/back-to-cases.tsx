"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useToDo } from "@/components/shared/cases-nav";
import { replacedScreenOf } from "@/modules/admin/application/replaced-screens";

/**
 * Faixa no topo das cinco telas que viraram Casos. Elas saíram do menu, mas continuam abertas por
 * link e favorito: aqui a pessoa lê para onde o assunto foi e volta. Com a Central sem responder, o
 * menu é o de antes e a faixa não aparece.
 */
export function BackToCases() {
  const screen = replacedScreenOf(usePathname() ?? "");
  const cases = useToDo();
  if (!screen || !cases) return null;

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 border-b border-[#e5e5e5] bg-[#fffbeb] px-4 text-sm text-[#1d1d1b] lg:px-6 print:hidden">
      <p className="py-1">
        {screen.label} agora faz parte de Casos{screen.subject ? `, em ${screen.subject}` : ""}.
      </p>
      <Link
        href={screen.href}
        className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2 focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-[#8a5300]"
      >
        Voltar para Casos
      </Link>
    </div>
  );
}
