"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { useAuth } from "@/modules/auth/application/use-auth";
import { ConfigTabs } from "./_components/config-tabs";

export default function ConfiguracoesLayout({ children }: { children: ReactNode }) {
  const { hasPermission } = useAuth();
  return (
    <div>
      <PageHeader title="Configurações" description="Mensagens automáticas, regras e contato do suporte." />
      {hasPermission("ORIENTATION") && (
        <p className="-mt-3 mb-4 text-xs text-[#737373]">
          As aulas da orientação de uso têm configuração própria:{" "}
          <Link href="/onboarding/configuracoes" className="font-medium text-[#1d1d1b] underline underline-offset-2">
            Orientação de uso › Configurações
          </Link>
          .
        </p>
      )}
      <ConfigTabs />
      {children}
    </div>
  );
}
