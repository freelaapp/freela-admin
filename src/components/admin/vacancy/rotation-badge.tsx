"use client";

import { AlertTriangle, BadgeCheck, Ban, Hourglass } from "lucide-react";

import type { AnyRotationView } from "@/modules/admin/infrastructure/rotation-api";
import {
  employerGroupOf,
  rotationBadge,
  sumsStoresLine,
  type RotationBadgeTone,
} from "@/modules/admin/application/rotation-presentation";

const TONE: Record<RotationBadgeTone, { cls: string; Icon: typeof Ban }> = {
  shadow: { cls: "border-[#e5e5e5] bg-[#f7f7f7] text-[#525252]", Icon: Hourglass },
  warn: { cls: "border-amber-200 bg-amber-50 text-amber-800", Icon: AlertTriangle },
  blocked: { cls: "border-red-200 bg-red-50 text-red-700", Icon: Ban },
  released: { cls: "border-green-200 bg-green-50 text-green-800", Icon: BadgeCheck },
};

/** Se a pessoa está desligada na lista (só `ENFORCE` e `decision = BLOCK`). */
export function isRotationBlocked(rotation: AnyRotationView | null | undefined): boolean {
  return rotationBadge(rotation)?.disabled ?? false;
}

/**
 * O selo do rodízio na linha de uma pessoa (`ux-f3-f4` §1.7): cinza no "só contando", âmbar perto,
 * vermelho no limite (a linha fica desligada) e verde com a liberação usada. Selo sempre com ícone
 * e texto. Sem `rotation` (chave desligada ou API de antes) não renderiza nada: a linha fica como
 * era. O link "Liberar com motivo" só aparece quando a linha está desligada e há quem trate dela.
 */
export function RotationBadgeLine({
  rotation,
  onRelease,
}: {
  rotation: AnyRotationView | null | undefined;
  /** Só quando há alvo para o diálogo (pessoa + empresa): sem ele, o link não aparece. */
  onRelease?: () => void;
}) {
  const badge = rotationBadge(rotation);
  if (!badge) return null;
  const { cls, Icon } = TONE[badge.tone];
  const sums = sumsStoresLine(employerGroupOf(rotation));
  return (
    <div data-testid="rotation-badge" className={`mt-1.5 rounded-md border px-2 py-1.5 text-[11px] leading-snug ${cls}`}>
      <p className="flex items-start gap-1.5">
        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          {badge.text}
          {sums ? `, ${sums}` : ""}
        </span>
      </p>
      {badge.canRelease && onRelease && (
        <button
          type="button"
          onClick={onRelease}
          className="mt-1 min-h-9 font-semibold underline underline-offset-2 sm:min-h-0"
        >
          Liberar com motivo
        </button>
      )}
    </div>
  );
}
