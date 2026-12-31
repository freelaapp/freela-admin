"use client";

import { Loader2 } from "lucide-react";

import { useOfferChanges } from "@/modules/admin/application/use-admin-offers";
import { planName } from "@/modules/admin/domain/plan-display";
import type { AdminOfferChange } from "@/modules/admin/infrastructure/offers-api";

const SOURCE_LABEL: Record<string, string> = {
  UPGRADE: "Subida de plano",
  DOWNGRADE: "Descida de plano",
  RENEWAL: "Renovação",
  LAPSED: "Não renovou",
  ADMIN: "Pelo painel",
};

const nameOf = (name: string | null | undefined, code: string | null | undefined) =>
  name || (code ? planName(code) : null);

function movement(change: AdminOfferChange): string {
  const from = nameOf(change.fromName, change.fromPlanCode);
  const to = nameOf(change.toName, change.toPlanCode) ?? "Plano sem nome na resposta";
  return from ? `${from} → ${to}` : to;
}

const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("pt-BR");
};

/** Histórico de trocas de plano de uma empresa da tabela nova. */
export function OfferChangesSection({ storeId }: { storeId: string }) {
  const changes = useOfferChanges(storeId);
  // API sem a rota: a seção não existe.
  if (changes.data === null) return null;

  return (
    <section className="border-t border-neutral-200 pt-5">
      <h3 className="font-medium mb-3">Trocas de plano</h3>
      {changes.isPending ? (
        <p className="text-sm text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
          Carregando…
        </p>
      ) : changes.isError ? (
        <p role="alert" className="text-sm text-neutral-700">
          Não conseguimos carregar as trocas de plano.
        </p>
      ) : changes.data.length === 0 ? (
        <p className="text-sm text-neutral-500">Nenhuma troca de plano registrada.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {changes.data.map((change, index) => (
            <li
              key={`${change.createdAt}-${index}`}
              className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-neutral-100 pb-2 break-words last:border-0"
            >
              <span className="font-medium">{movement(change)}</span>
              <span className="text-neutral-600">
                {SOURCE_LABEL[change.source] ?? change.source}
              </span>
              {change.reason && <span className="text-neutral-500">· {change.reason}</span>}
              <span className="ml-auto text-neutral-400 tabular-nums">
                {when(change.createdAt)}
                {change.actorEmail ? ` · ${change.actorEmail}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
