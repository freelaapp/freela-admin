"use client";

import Link from "next/link";

import { REPLACED_SCREENS } from "@/modules/admin/application/replaced-screens";
import { useSupportRequestsEnabled } from "@/modules/admin/application/use-support-requests";
import { useAuth } from "@/modules/auth/application/use-auth";

import { LINK_BUTTON } from "./case-states";

/**
 * O que foi decidido antes da aba não virou caso: continua nas telas que saíram do menu.
 * Verificação de serviços e Financeiro não entram: elas seguem no menu.
 */
export function OldScreens() {
  const { hasPermission } = useAuth();
  // "Solicitações" tem chave própria na API: sem ela, o menu também não mostra.
  const { enabled: requests } = useSupportRequestsEnabled(hasPermission("JOBS"));
  const screens = REPLACED_SCREENS.filter(
    (s) =>
      hasPermission(s.permission) && (s.path !== "/fila-do-suporte/solicitacoes" || requests),
  );
  if (screens.length === 0) return null;
  return (
    <details className="px-3 pb-3 text-sm text-[#1d1d1b]">
      <summary className="cursor-pointer py-3 lg:py-1">Telas de antes</summary>
      <p className="text-[#525252]">O que foi decidido antes de a aba Casos existir está nestas telas.</p>
      <ul aria-label="Telas de antes">
        {screens.map((s) => (
          <li key={s.path}>
            <Link href={s.path} className={LINK_BUTTON}>
              {s.label}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
