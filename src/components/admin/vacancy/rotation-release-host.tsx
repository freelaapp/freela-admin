"use client";

import {
  ReleaseDialog,
  type ReleaseTarget,
} from "@/app/(auth)/rodizio/_components/release-dialog";
import { useRotationSummary } from "@/modules/admin/application/use-rotation";
import type { RotationRelease } from "@/modules/admin/infrastructure/rotation-api";

export interface RotationReleaseRequest {
  target: ReleaseTarget;
  /** "Colocar na vaga" recusado: a data sugerida (o dia da vaga). */
  initialValidUntil?: string;
  /** Com ele, o botão vira "Liberar e colocar {nome}" e, depois de criar, refaz o aceite. */
  place?: (release: RotationRelease) => Promise<void> | void;
}

/**
 * Monta o diálogo "Liberar com motivo" dentro da vaga (candidatos, suplentes, "Colocar na vaga").
 * Só existe montado quando alguém pediu a liberação; o `summary` (para mostrar o tamanho da
 * exceção) só é lido aqui, então as telas de vaga não fazem nenhuma chamada nova por si.
 */
export function RotationReleaseHost({
  request,
  onClose,
}: {
  request: RotationReleaseRequest | null;
  onClose: () => void;
}) {
  const summary = useRotationSummary(Boolean(request));
  if (!request) return null;
  return (
    <ReleaseDialog
      target={request.target}
      summary={summary.data}
      initialValidUntil={request.initialValidUntil}
      placeLabel={request.place ? "Colocar" : undefined}
      onReleased={request.place}
      onClose={onClose}
    />
  );
}
