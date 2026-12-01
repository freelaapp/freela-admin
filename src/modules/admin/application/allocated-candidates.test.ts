import { describe, expect, it } from "vitest";
import { showOthersLabel, slotLabel, splitAllocated } from "./allocated-candidates";

const c = (id: string, status: string) => ({ id, status });

describe("splitAllocated (alocados no topo do detalhe da vaga)", () => {
  it("sem titular aceito não separa nada (antes da alocação a lista fica como sempre)", () => {
    const lista = [c("a", "PENDING"), c("b", "NOT_SELECTED")];
    expect(splitAllocated(lista, [{ candidacyId: "b", position: 1 }])).toBeNull();
  });

  it("titular primeiro, depois suplente 1 e 2 pela posição da lista de reservas; os demais na ordem de antes", () => {
    const lista = [
      c("p1", "PENDING"),
      c("s2", "NOT_SELECTED"),
      c("tit", "ACCEPTED"),
      c("r1", "REJECTED"),
      c("s1", "PENDING"),
      c("w", "WITHDRAWN"),
    ];
    const out = splitAllocated(lista, [
      { candidacyId: "s2", position: 2 },
      { candidacyId: "s1", position: 1 },
    ])!;
    expect(out.allocated.map((a) => [a.candidacy.id, slotLabel(a.slot)])).toEqual([
      ["tit", "Titular"],
      ["s1", "Suplente 1"],
      ["s2", "Suplente 2"],
    ]);
    expect(out.others.map((o) => o.id)).toEqual(["p1", "r1", "w"]);
  });

  it("o suplente nunca vai para os recolhidos, mesmo com status de 'não selecionado' ou pendente", () => {
    const lista = [c("tit", "ACCEPTED"), c("s1", "NOT_SELECTED"), c("x", "NOT_SELECTED")];
    const out = splitAllocated(lista, [{ candidacyId: "s1", position: 1 }])!;
    expect(out.others.map((o) => o.id)).toEqual(["x"]);
    expect(out.allocated.map((a) => a.candidacy.id)).toContain("s1");
  });

  it("suplente fora da lista de candidatos, repetido ou igual ao titular não duplica cartão", () => {
    const lista = [c("tit", "ACCEPTED"), c("s1", "PENDING")];
    const out = splitAllocated(lista, [
      { candidacyId: "sumiu", position: 1 },
      { candidacyId: "s1", position: 2 },
      { candidacyId: "s1", position: 2 },
      { candidacyId: "tit", position: 3 },
    ])!;
    expect(out.allocated.map((a) => a.candidacy.id)).toEqual(["tit", "s1"]);
    expect(out.others).toEqual([]);
  });

  it("textos do selo e do botão", () => {
    expect(slotLabel({ kind: "titular" })).toBe("Titular");
    expect(slotLabel({ kind: "reserve", position: 2 })).toBe("Suplente 2");
    expect(showOthersLabel(1)).toBe("Mostrar o outro candidato");
    expect(showOthersLabel(14)).toBe("Mostrar os outros 14 candidatos");
  });
});
