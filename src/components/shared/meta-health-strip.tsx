"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { OctagonAlert } from "lucide-react";
import { useMetaHealthStatus } from "@/modules/admin/application/use-meta-health-status";
import { formatSince, metaFailureReason } from "@/modules/admin/application/notification-events-presentation";

/** Aba Mensagens de Configurações: lá fica o aviso detalhado (`MetaHealthBanner`), sem repetir aqui. */
export const META_HEALTH_DETAILS_HREF = "/configuracoes";

/** "04/12" no horário de Brasília (a linha curta do celular). */
function formatDay(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(
    new Date(iso),
  );
}

/**
 * Faixa vermelha fina no topo de todas as telas do painel quando a Meta está recusando as mensagens
 * (`state === "FAILING"` na rota leve da API). Não fecha: some sozinha quando a Meta volta a aceitar.
 * No celular fica numa linha (título curto e o link); o motivo aparece da largura `sm` em diante.
 */
export function MetaHealthStrip() {
  const pathname = (usePathname() ?? "").replace(/\/+$/, "") || "/";
  const { data } = useMetaHealthStatus();
  if (data?.state !== "FAILING" || pathname === META_HEALTH_DETAILS_HREF) return null;

  const reason = metaFailureReason(data.lastError);
  return (
    <div role="alert" className="shrink-0 bg-red-700 px-4 py-0.5 text-xs text-white lg:px-6 print:hidden">
      <div className="flex items-center gap-2">
        <OctagonAlert className="h-4 w-4 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 truncate sm:whitespace-normal">
          <span className="font-semibold sm:hidden">
            WhatsApp oficial parado{data.since ? ` desde ${formatDay(data.since)}` : ""}
          </span>
          <span className="hidden font-semibold sm:inline">
            WhatsApp oficial parado{data.since ? ` desde ${formatSince(data.since)}` : ""}.
          </span>
          <span className="hidden sm:inline">
            {" "}
            A Meta está recusando as mensagens{reason ? ` ${reason}` : ""}. Enquanto isso, as pessoas recebem só o push
            e, se têm e-mail, o e-mail.
          </span>
        </p>
        <Link
          href={META_HEALTH_DETAILS_HREF}
          className="inline-flex min-h-9 shrink-0 items-center font-medium underline underline-offset-2 sm:min-h-0"
        >
          Ver detalhes
        </Link>
      </div>
    </div>
  );
}
