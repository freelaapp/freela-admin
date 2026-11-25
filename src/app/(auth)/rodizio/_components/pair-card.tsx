"use client";

import { AlertTriangle, CheckCircle2, CircleDot, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ReportItem, RotationMode } from "@/modules/admin/infrastructure/rotation-api";
import {
  employerSumsLine,
  employerTitle,
  formatDayMonth,
  pairCountsLine,
  pairStatusLabel,
  shiftsLine,
} from "@/modules/admin/application/rotation-presentation";

/** Ícone e cor de cada situação (selo sempre com ícone e texto, `ux.md` §0). */
function StatusChip({ item }: { item: ReportItem }) {
  const label = pairStatusLabel(item);
  if (!label) return null;
  const tone =
    item.status === "OVER" || item.status === "LIMIT"
      ? { cls: "bg-red-50 text-red-700", Icon: ShieldAlert }
      : item.status === "WARN"
        ? { cls: "bg-amber-50 text-amber-800", Icon: AlertTriangle }
        : { cls: "bg-green-50 text-green-700", Icon: CheckCircle2 };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${tone.cls}`}>
      <tone.Icon className="h-3 w-3" aria-hidden />
      {label}
    </span>
  );
}

/**
 * O cartão do par freelancer + empresa (`ux-f3-f4` §3.2). A conta e as datas vêm da API; o cartão só
 * monta o texto. "Voltar a partir de" nunca é calculado aqui.
 */
export function PairCard({
  item,
  mode,
  onRelease,
  onRevoke,
}: {
  item: ReportItem;
  mode: RotationMode;
  onRelease: (item: ReportItem) => void;
  onRevoke: (item: ReportItem) => void;
}) {
  const atLimit = item.status === "LIMIT" || item.status === "OVER";
  const title = employerTitle(item.employerGroup);
  return (
    <li className="rounded-lg border border-[#e5e5e5] bg-white p-3" data-testid="rotation-pair">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold text-[#1d1d1b]">
          {item.providerName ?? "Freelancer sem nome"} · {title}
        </p>
        <StatusChip item={item} />
      </div>
      <p className="mt-1 text-xs text-[#1d1d1b]">{pairCountsLine(item)}</p>
      {atLimit && item.availableFrom && (
        <p className="text-xs text-[#737373]">Volta a partir de {formatDayMonth(item.availableFrom)}</p>
      )}
      <p className="mt-1 text-xs text-[#737373]">{shiftsLine(item.shifts)}</p>
      {item.employerGroup.stores.length > 1 && (
        <p className="text-xs text-[#737373]">{employerSumsLine(item.employerGroup)}</p>
      )}
      {mode !== "OFF" && item.pendingLotAnswer && (
        <p className="mt-1 inline-flex items-center gap-1 text-xs text-[#8a5a00]">
          <CircleDot className="h-3 w-3" aria-hidden />
          Escolhido(a) de um lote e ainda sem responder o &quot;Ainda pode vir?&quot;
        </p>
      )}
      {item.release && (
        <p className="mt-1 text-xs text-[#1d1d1b]">
          Liberado até {formatDayMonth(item.release.validUntil)}
          {item.release.byName ? ` por ${item.release.byName}` : ""}: &quot;{item.release.reason}&quot;
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {atLimit && !item.release && (
          <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => onRelease(item)}>
            Liberar com motivo
          </Button>
        )}
        {item.release && (
          <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={() => onRevoke(item)}>
            Desfazer liberação
          </Button>
        )}
      </div>
    </li>
  );
}
