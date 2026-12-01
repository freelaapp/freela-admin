import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { VacancyCandidacyItem } from "@/modules/admin/infrastructure/admin-api";
import { VacancyCandidacyList } from "./vacancy-candidacy-list";

/**
 * Reunião de 30/11 (A6): no detalhe da vaga, depois que há titular aceito, os alocados vêm no
 * topo ranqueados (titular, suplente 1, suplente 2 — posição da lista de reservas) e os demais
 * ficam atrás de "Mostrar os outros N candidatos". Antes do aceite, nada muda.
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

describe("VacancyCandidacyList — alocados no topo (reunião de 30/11)", () => {
  it("com titular aceito: titular, suplente 1 e suplente 2 no topo; os outros escondidos atrás do botão", () => {
    renderList(fechada(), { allocation: { reserves: reservas } });

    expect(ordem()).toEqual(["Duda", "Caio", "Ana"]);
    expect(screen.getAllByTestId("selo-alocado").map((s) => s.textContent)).toEqual([
      "Titular",
      "Suplente 1",
      "Suplente 2",
    ]);
    expect(screen.getByTestId("alocados-titulo")).toHaveTextContent(
      "Alocados na vaga: titular e 2 suplentes, na ordem de chamada",
    );
    // O suplente continua "Pendente"/"Não selecionado" na candidatura: esse status não aparece.
    expect(screen.queryByText("Não selecionado")).not.toBeInTheDocument();
    expect(screen.queryByText("Pendente")).not.toBeInTheDocument();
    // O total do título continua o de todos os candidatos.
    expect(screen.getByText(/Candidatos \(5\)/)).toBeInTheDocument();

    const botao = screen.getByRole("button", { name: "Mostrar os outros 2 candidatos" });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(botao);
    expect(ordem()).toEqual(["Duda", "Caio", "Ana", "Bia", "Enzo"]);
    expect(screen.getByRole("button", { name: "Esconder os outros candidatos" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Esconder os outros candidatos" }));
    expect(ordem()).toEqual(["Duda", "Caio", "Ana"]);
  });

  it("os botões dos cartões escondidos continuam funcionando depois de \"Mostrar os outros\"", () => {
    const onReinstate = vi.fn();
    const lista = [
      ...fechada(),
      item("f", "Fabi", { status: "CANCELLED_BY_CONTRACTOR", acceptedAt: "2026-11-30T14:00:00.000Z" }),
    ];
    renderList(lista, { allocation: { reserves: reservas }, onReinstate });
    expect(screen.queryByRole("button", { name: /Recolocar na vaga/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar os outros 3 candidatos" }));
    fireEvent.click(screen.getByRole("button", { name: /Recolocar na vaga/ }));
    expect(onReinstate).toHaveBeenCalledWith("f", "Fabi");
  });

  it("sem titular aceito (antes da alocação) a lista fica como sempre: ordem da API, sem botão nem selo", () => {
    const lista = fechada().map((c) => (c.id === "d" ? { ...c, status: "PENDING", acceptedAt: null } : c));
    renderList(lista, { allocation: { reserves: reservas } });
    expect(ordem()).toEqual(["Ana", "Bia", "Caio", "Duda", "Enzo"]);
    expect(screen.queryByTestId("selo-alocado")).not.toBeInTheDocument();
    expect(screen.queryByTestId("alocados-titulo")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mostrar o/ })).not.toBeInTheDocument();
  });

  it("sem a lista de suplentes (Vagas — Casa, ou reservas ainda carregando) nada é escondido", () => {
    renderList(fechada());
    expect(ordem()).toEqual(["Ana", "Bia", "Caio", "Duda", "Enzo"]);
    expect(screen.getByText("Aceito")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mostrar o/ })).not.toBeInTheDocument();
  });

  it("titular sem suplentes: só ele no topo e \"Mostrar os outros N\"; todos alocados ⇒ sem botão", () => {
    const { unmount } = renderList(fechada(), { allocation: { reserves: [] } });
    expect(ordem()).toEqual(["Duda"]);
    expect(screen.getByTestId("alocados-titulo")).toHaveTextContent(/^Alocados na vaga: titular$/);
    expect(screen.getByRole("button", { name: "Mostrar os outros 4 candidatos" })).toBeInTheDocument();
    unmount();

    renderList(fechada().filter((c) => ["a", "c", "d"].includes(c.id)), { allocation: { reserves: reservas } });
    expect(ordem()).toEqual(["Duda", "Caio", "Ana"]);
    expect(screen.queryByRole("button", { name: /Mostrar o/ })).not.toBeInTheDocument();
  });

  it("no modo \"Escolher titular e suplentes\" não agrupa (a marcação é sobre a lista inteira)", () => {
    renderList(fechada(), {
      allocation: { reserves: reservas },
      chooseMode: {
        selection: { principal: null, reserves: [null, null] },
        onToggle: vi.fn(),
        reserveEligibleIds: new Set(),
        maxReserves: 2,
        onReview: vi.fn(),
      },
    });
    expect(screen.queryByTestId("alocados-titulo")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mostrar o/ })).not.toBeInTheDocument();
  });

  it("\"Mais perto primeiro\" só aparece com os outros à mostra e vale para eles; os alocados ficam no topo", () => {
    const comKm = (km: number) =>
      ({ provider: { distanceInKm: km, distanceApprox: false, totalRatings: 0, averageRating: null } }) as Partial<VacancyCandidacyItem>;
    const lista = [
      item("a", "Ana", { status: "PENDING", ...comKm(1) }),
      item("b", "Bia", comKm(9)),
      item("c", "Caio", comKm(5)),
      item("d", "Duda", { status: "ACCEPTED", ...comKm(20) }),
      item("e", "Enzo", { status: "REJECTED", ...comKm(2) }),
    ];
    renderList(lista, { allocation: { reserves: [{ candidacyId: "c", position: 1 }] } });
    expect(screen.queryByRole("group", { name: "Ordenar candidatos" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar os outros 3 candidatos" }));
    fireEvent.click(screen.getByRole("button", { name: "Mais perto primeiro" }));
    expect(ordem()).toEqual(["Duda", "Caio", "Ana", "Enzo", "Bia"]);
  });
});
