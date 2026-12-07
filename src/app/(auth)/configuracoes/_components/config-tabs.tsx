"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export const CONFIG_TABS = [
  { label: "Mensagens", href: "/configuracoes" },
  { label: "Regras", href: "/configuracoes/regras" },
  { label: "Contato", href: "/configuracoes/contato" },
] as const;

/** Abas de Configurações, cada uma com endereço próprio (mesmo padrão das abas da Orientação de uso). */
export function ConfigTabs() {
  const pathname = (usePathname() ?? "").replace(/\/+$/, "") || "/";
  const active = (href: string) => (href === "/configuracoes" ? pathname === href : pathname.startsWith(href));
  return (
    <nav aria-label="Seções de Configurações" className="mb-4 flex border-b border-[#e5e5e5]">
      {CONFIG_TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={active(tab.href) ? "page" : undefined}
          className={cn(
            "flex min-h-11 flex-1 items-center justify-center border-b-2 px-3 py-2.5 text-sm font-medium sm:flex-none sm:px-5",
            active(tab.href)
              ? "border-[#eca826] text-[#1d1d1b]"
              : "border-transparent text-[#737373] hover:text-[#1d1d1b]",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
