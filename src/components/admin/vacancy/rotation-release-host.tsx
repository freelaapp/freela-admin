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
  /** O mesmo aviso do "Colocar na vaga", perguntado antes de liberar e colocar. */
  confirmPlace?: string;
}

/**
 * O pedido de "Liberar com motivo" feito na linha de um candidato. Só um candidato PENDENTE FORA do
 * modo "Escolher titular e suplentes" vira "Liberar e colocar" (com o aviso do "Colocar na vaga");
 * no modo Escolher a liberação é só liberar (quem se quer como suplente não entra como titular).
 */
export function rowReleaseRequest(input: {
  target: ReleaseTarget;
  initialValidUntil?: string;
  pending: boolean;
  choosing: boolean;
  confirmPlace: string;
  place: () => Promise<void> | void;
}): RotationReleaseRequest {
  const { target, initialValidUntil, pending, choosing, confirmPlace, place } = input;
  return {
    target,
    initialValidUntil,
    ...(pending && !choosing ? { place, confirmPlace } : {}),
  };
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
      confirmPlace={request.confirmPlace}
      onClose={onClose}
    />
  );
}
