"use client";

import { ContractorPicker } from "@/components/shared/contractor-picker";

/** As lojas de um ciclo, a principal primeiro. */
export const cycleStoreIds = (cycle: { targetContractorUserId: string; contractorUserIds?: string[] }): string[] =>
  cycle.contractorUserIds?.length ? cycle.contractorUserIds : [cycle.targetContractorUserId];

/** Lojas de um ciclo, "A + B". `labelOf` vem de `useContractorNames`. */
export function redesLabel(
  labelOf: (userId: string) => string,
  cycle: { targetContractorUserId: string; contractorUserIds?: string[] },
): string {
  return cycleStoreIds(cycle).map(labelOf).join(" + ");
}

/** Seleciona a rede (contratante) pelo `userId`, procurando no banco. */
export function RedeSelect({
  value, onChange, disabled, id = "rede",
}: { value: string; onChange: (userId: string) => void; disabled?: boolean; id?: string }) {
  return (
    <ContractorPicker
      id={id}
      label="Rede"
      valueKey="userId"
      value={value || null}
      onChange={(userId) => onChange(userId ?? "")}
      clearLabel="Selecione a rede"
      disabled={disabled}
    />
  );
}
