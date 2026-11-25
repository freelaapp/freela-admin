import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { RotationView } from "@/modules/admin/infrastructure/rotation-api";
import { ChooseConfirmDialog } from "./choose-confirm-dialog";

const GROUP = {
  key: "CNPJ:11222333",
  kind: "CNPJ_ROOT",
  label: "Bar do Zé",
  cnpjRoot: "11.222.333",
  stores: [{ contractorId: "c1", name: "Bar do Zé Pinheiros" }],
};

function rotation(over: Partial<RotationView>): RotationView {
  return {
    mode: "ENFORCE",
    level: "OK",
    decision: "ALLOW",
    window: null,
    short: { used: 0, withThis: 1, limit: 3, days: 7 },
    long: { used: 1, withThis: 2, limit: 15, days: 30 },
    employerGroup: GROUP,
    release: null,
    released: false,
    availableFrom: null,
    ...over,
  };
}

function renderIt(principal: Parameters<typeof ChooseConfirmDialog>[0]["principal"], reserves: Parameters<typeof ChooseConfirmDialog>[0]["reserves"]) {
  return render(
    <ChooseConfirmDialog
      vacancyId="v1"
      subtitle="Atendente · sex 06/11"
      company="Bar do Zé"
      valueLabel="R$ 100,00"
      way="PIX"
      principal={principal}
      reserves={reserves}
      maxReserves={2}
      autoFill={false}
      othersCount={0}
      roundInProgress={false}
      submit={vi.fn()}
      busy={false}
      onClose={vi.fn()}
      onDone={vi.fn()}
    />,
  );
}

describe("ChooseConfirmDialog com rodízio (I3)", () => {
  it("mostra o selo 'perto do limite' do titular e do suplente na revisão", () => {
    renderIt(
      { id: "a", name: "Maria Souza", rotation: rotation({ level: "WARN", decision: "WARN", window: "LONG", long: { used: 12, withThis: 13, limit: 15, days: 30 } }) },
      [{ id: "b", name: "Joana Lima", rotation: rotation({ level: "WARN", decision: "WARN", window: "SHORT", short: { used: 2, withThis: 3, limit: 3, days: 7 } }) }],
    );
    const badges = screen.getAllByTestId("rotation-badge");
    expect(badges).toHaveLength(2);
    expect(badges[0]).toHaveTextContent("Perto do limite: com esta vaga, 13 de 15 em 30 dias");
    expect(badges[1]).toHaveTextContent("Perto do limite");
    // Revisão: sem botão de liberar aqui.
    expect(screen.queryByRole("button", { name: "Liberar com motivo" })).not.toBeInTheDocument();
  });

  it("mostra a liberação usada", () => {
    renderIt(
      { id: "a", name: "Maria Souza", rotation: rotation({ level: "BLOCKED", decision: "ALLOW", released: true, release: { extraShifts: 1, validUntil: "2026-12-10", byName: "Ana", reason: "Evento fechado" }, window: "SHORT", short: { used: 3, withThis: 4, limit: 3, days: 7 } }) },
      [],
    );
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent("Liberado até 10/12");
  });

  it("sem `rotation` (chave desligada): sem selo, como hoje", () => {
    renderIt({ id: "a", name: "Maria Souza" }, [{ id: "b", name: "Joana Lima" }]);
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
  });
});
