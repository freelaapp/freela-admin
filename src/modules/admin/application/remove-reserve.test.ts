import { describe, expect, it } from "vitest";

import type { VacancyReservesView } from "../infrastructure/admin-api";
import {
  SUPLENTE_CHAMADA_ABERTA,
  SUPLENTE_LISTA_FECHADA,
  SUPLENTES_DESLIGADOS,
  mesmaLista,
  planoTirarSuplente,
} from "./remove-reserve";

const linha = (id: string, name: string, position: number, status = "HELD") => ({
  candidacyId: id,
  name,
  reserveId: `r-${id}`,
  position,
  status,
  designatedBy: "CONTRACTOR",
});

const VIEW: VacancyReservesView = {
  enabled: true,
  max: 2,
  holdUntil: "2026-12-03T20:00:00.000Z",
  principal: { candidacyId: "c-ana", name: "Ana Souza" },
  // Fora de ordem de propósito: a ordem de chamada é a `position`.
  chosen: [linha("c-cai", "Cai Rocha", 2), linha("c-bia", "Bia Lima", 1)],
  candidates: [],
  canChoose: true,
  canCall: true,
  reserves: [],
  eligible: [],
  openCall: null,
  history: { calls: [], principalChanges: [] },
};

describe("planoTirarSuplente (Desvincular suplente, 03/12)", () => {
  it("tirar o suplente 1 deixa o 2, na ordem de chamada", () => {
    expect(planoTirarSuplente(VIEW, "c-bia", "Bia Lima")).toEqual({
      tipo: "tirar",
      ids: ["c-cai"],
      ficam: ["Cai Rocha"],
    });
  });

  it("tirar o suplente 2 deixa o 1", () => {
    expect(planoTirarSuplente(VIEW, "c-cai", "Cai Rocha")).toEqual({
      tipo: "tirar",
      ids: ["c-bia"],
      ficam: ["Bia Lima"],
    });
  });

  it("único suplente: a lista vai vazia (tira todos)", () => {
    const view = { ...VIEW, chosen: [linha("c-bia", "Bia Lima", 1)] };
    expect(planoTirarSuplente(view, "c-bia", "Bia Lima")).toEqual({ tipo: "tirar", ids: [], ficam: [] });
  });

  it("API anterior (sem `chosen`): usa `reserves`", () => {
    const view = { ...VIEW, chosen: undefined, reserves: [linha("c-bia", "Bia Lima", 1)] };
    expect(planoTirarSuplente(view, "c-bia", "Bia Lima")).toEqual({ tipo: "tirar", ids: [], ficam: [] });
  });

  it("quem já não está na lista: 'fora', com a frase", () => {
    expect(planoTirarSuplente(VIEW, "c-zé", "Zé")).toEqual({
      tipo: "fora",
      mensagem: "Zé já não está na lista de suplentes.",
    });
  });

  it("chamada aberta (ou alguém OFERECIDO): travada, sem PUT", () => {
    const comChamada = { ...VIEW, openCall: { callId: "k1" } as VacancyReservesView["openCall"] };
    expect(planoTirarSuplente(comChamada, "c-bia", "Bia")).toEqual({
      tipo: "travada",
      mensagem: SUPLENTE_CHAMADA_ABERTA,
    });
    const oferecido = { ...VIEW, chosen: [linha("c-bia", "Bia Lima", 1, "OFFERED"), linha("c-cai", "Cai Rocha", 2)] };
    expect(planoTirarSuplente(oferecido, "c-cai", "Cai").tipo).toBe("travada");
  });

  it("lista que não pode mais mudar (`canChoose` falso ou ausente): travada", () => {
    expect(planoTirarSuplente({ ...VIEW, canChoose: false }, "c-bia", "Bia")).toEqual({
      tipo: "travada",
      mensagem: SUPLENTE_LISTA_FECHADA,
    });
    expect(planoTirarSuplente({ ...VIEW, canChoose: undefined }, "c-bia", "Bia").tipo).toBe("travada");
  });

  it("suplentes desligados: travada", () => {
    expect(planoTirarSuplente({ ...VIEW, enabled: false }, "c-bia", "Bia")).toEqual({
      tipo: "travada",
      mensagem: SUPLENTES_DESLIGADOS,
    });
  });
});

describe("mesmaLista", () => {
  it("mesmas pessoas na mesma ordem", () => {
    expect(mesmaLista(["a", "b"], ["a", "b"])).toBe(true);
    expect(mesmaLista([], [])).toBe(true);
  });
  it("ordem ou tamanho diferente", () => {
    expect(mesmaLista(["a", "b"], ["b", "a"])).toBe(false);
    expect(mesmaLista(["a"], ["a", "b"])).toBe(false);
  });
});
