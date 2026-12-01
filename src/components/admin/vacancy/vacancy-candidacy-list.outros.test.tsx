import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { VacancyCandidacyItem } from "@/modules/admin/infrastructure/admin-api";
import { VacancyCandidacyList } from "./vacancy-candidacy-list";

/**
 * Modo operacional do detalhe da vaga (lote de 30/11, telas.md a.8): titular e suplentes sobem para
 * "Quem vai trabalhar"; a lista mostra só os OUTROS candidatos, atrás do botão.
 */
function item(id: string, name: string, overrides: Partial<VacancyCandidacyItem> = {}): VacancyCandidacyItem {
  return {
    id,
    providerId: `prov-${id}`,
    providerName: name,
    providerPhone: null,
    providerEmail: null,
    status: "NOT_SELECTED",
    createdAt: "2026-11-30T15:00:00.000Z",
    ...overrides,
  };
}

const NOMES = /^(Ana|Bia|Caio|Duda|Enzo|Fabi)$/;
/** Os nomes na ordem em que aparecem na lista. */
const ordem = () =>
  within(screen.getByTestId("lista-candidatos"))
    .queryAllByText(NOMES)
    .map((el) => el.textContent);

/** Vaga fechada: a Duda é a titular; o Caio é o suplente 1 e a Ana a suplente 2 (status de candidatura de sempre). */
const fechada = () => [
  item("a", "Ana", { status: "PENDING" }),
  item("b", "Bia"),
  item("c", "Caio"),
  item("d", "Duda", { status: "ACCEPTED", acceptedAt: "2026-11-30T16:00:00.000Z" }),
  item("e", "Enzo", { status: "REJECTED" }),
];
const reservas = [
  { candidacyId: "a", position: 2 },
  { candidacyId: "c", position: 1 },
];

function renderList(
  candidacies: VacancyCandidacyItem[],
  extra: Partial<Parameters<typeof VacancyCandidacyList>[0]> = {},
) {
  return render(
    <VacancyCandidacyList candidacies={candidacies} loading={false} onConfirm={vi.fn()} confirming={false} {...extra} />,
  );
}

describe("VacancyCandidacyList — só os outros candidatos (modo operacional)", () => {
  it("não desenha titular nem suplentes; os outros ficam atrás do botão", () => {
    renderList(fechada(), { allocation: { reserves: reservas, hideAllocated: true } });
    expect(ordem()).toEqual([]);
    expect(screen.queryByTestId("alocados-titulo")).toBeNull();
    const botao = screen.getByRole("button", { name: "Mostrar os outros 2 candidatos" });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(botao);
    expect(screen.getByTestId("outros-titulo")).toHaveTextContent("Outros candidatos (2)");
    expect(ordem()).toEqual(["Bia", "Enzo"]);
    expect(screen.getByRole("button", { name: "Esconder os outros candidatos" })).toHaveAttribute("aria-expanded", "true");
  });

  it("um só outro: 'Mostrar o outro candidato'", () => {
    renderList(fechada().filter((c) => c.id !== "e"), { allocation: { reserves: reservas, hideAllocated: true } });
    expect(screen.getByRole("button", { name: "Mostrar o outro candidato" })).toBeInTheDocument();
  });

  it("nenhum outro: texto pequeno, sem botão", () => {
    renderList(
      fechada().filter((c) => c.id !== "e" && c.id !== "b"),
      { allocation: { reserves: reservas, hideAllocated: true } },
    );
    expect(screen.getByText("Nenhum outro candidato.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mostrar/ })).toBeNull();
  });

  it("sem titular aceito: a lista de sempre, mesmo no modo", () => {
    renderList(
      fechada().map((c) => (c.status === "ACCEPTED" ? { ...c, status: "PENDING" } : c)),
      { allocation: { reserves: reservas, hideAllocated: true } },
    );
    expect(ordem()).toEqual(["Ana", "Bia", "Caio", "Duda", "Enzo"]);
  });
});
