/**
 * Reunião de 30/11 (detalhe da vaga no Admin): depois que a vaga tem titular aceito, a lista de
 * candidatos abre pelos ALOCADOS ranqueados — titular, suplente 1, suplente 2 — e os demais ficam
 * recolhidos. Pura: a tela só desenha o que sai daqui.
 *
 * Uma vaga tem um lugar só (várias pessoas no mesmo turno são várias vagas num lote) e até 2
 * suplentes. O suplente NÃO muda de status na candidatura (continua pendente ou "não
 * selecionado"): quem diz que ele é suplente é a lista de reservas da vaga (rota `/reserves`, a
 * mesma do bloco "Suplentes"), com a posição de chamada.
 */

/** Lugar de um alocado: o titular ou o suplente na posição de chamada (1, 2). */
export type AllocatedSlot = { kind: "titular" } | { kind: "reserve"; position: number };

export interface AllocatedCandidate<T> {
  candidacy: T;
  slot: AllocatedSlot;
}

export interface AllocatedSplit<T> {
  /** Titular primeiro, depois os suplentes na ordem de chamada. Nunca recolhidos. */
  allocated: AllocatedCandidate<T>[];
  /** Os demais candidatos, na ordem que vieram. */
  others: T[];
}

/** Uma linha da lista de reservas: quem é e em que posição será chamado. */
export interface ReserveRef {
  candidacyId: string;
  position: number;
}

/**
 * Separa os alocados dos demais. `null` = ainda não há titular aceito: a lista fica como sempre
 * (antes da alocação, nada muda).
 */
export function splitAllocated<T extends { id: string; status: string }>(
  candidacies: readonly T[],
  reserves: readonly ReserveRef[],
): AllocatedSplit<T> | null {
  const titulars = candidacies.filter((c) => c.status === "ACCEPTED");
  if (titulars.length === 0) return null;

  const byId = new Map(candidacies.map((c) => [c.id, c]));
  const taken = new Set(titulars.map((c) => c.id));
  const allocated: AllocatedCandidate<T>[] = titulars.map((c) => ({ candidacy: c, slot: { kind: "titular" } }));

  for (const r of [...reserves].sort((a, b) => a.position - b.position)) {
    const c = byId.get(r.candidacyId);
    // Suplente que não está na lista de candidatos (ou repetido) não tem cartão para mostrar.
    if (!c || taken.has(c.id)) continue;
    taken.add(c.id);
    allocated.push({ candidacy: c, slot: { kind: "reserve", position: r.position } });
  }

  return { allocated, others: candidacies.filter((c) => !taken.has(c.id)) };
}

/** "TITULAR" / "SUPLENTE 1" — o selo do cartão. */
export function slotLabel(slot: AllocatedSlot): string {
  return slot.kind === "titular" ? "Titular" : `Suplente ${slot.position}`;
}

/** "Mostrar os outros 14 candidatos" / "Mostrar o outro candidato". */
export function showOthersLabel(count: number): string {
  return count === 1 ? "Mostrar o outro candidato" : `Mostrar os outros ${count} candidatos`;
}
