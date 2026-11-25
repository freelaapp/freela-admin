import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { VacancyCandidacyItem } from "@/modules/admin/infrastructure/admin-api";
import type { RotationView } from "@/modules/admin/infrastructure/rotation-api";
import { VacancyCandidacyList } from "./vacancy-candidacy-list";

const GROUP = {
  key: "CNPJ:11222333",
  kind: "CNPJ_ROOT",
  label: "Bar do Zé",
  cnpjRoot: "11.222.333",
  stores: [
    { contractorId: "c1", name: "Bar do Zé Pinheiros" },
    { contractorId: "c2", name: "Bar do Zé Moema" },
  ],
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

function item(r?: RotationView, over: Partial<VacancyCandidacyItem> = {}): VacancyCandidacyItem {
  return {
    id: "cand-1",
    providerId: "prov-1",
    providerName: "Maria Souza",
    providerPhone: null,
    providerEmail: null,
    status: "PENDING",
    createdAt: "2026-11-24T15:00:00.000Z",
    ...(r ? { rotation: r } : {}),
    ...over,
  };
}

function renderList(candidacies: VacancyCandidacyItem[], extra: Partial<Parameters<typeof VacancyCandidacyList>[0]> = {}) {
  return render(
    <VacancyCandidacyList candidacies={candidacies} loading={false} onConfirm={vi.fn()} confirming={false} {...extra} />,
  );
}

const BLOCKED = rotation({
  level: "BLOCKED",
  decision: "BLOCK",
  window: "SHORT",
  short: { used: 3, withThis: 4, limit: 3, days: 7 },
  availableFrom: "2026-12-09",
});

describe("VacancyCandidacyList: rodízio (F3, A4)", () => {
  it("sem `rotation` na resposta (chave desligada): nada novo na linha, botão habilitado", () => {
    const onAccept = vi.fn();
    renderList([item()], { onAccept });
    expect(screen.queryByTestId("rotation-badge")).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: /colocar na vaga/i });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onAccept).toHaveBeenCalledWith("cand-1", "Maria Souza");
  });

  it("ENFORCE no limite: selo vermelho com a soma das lojas e botão desligado", () => {
    renderList([item(BLOCKED)], { onAccept: vi.fn() });
    const badge = screen.getByTestId("rotation-badge");
    expect(badge).toHaveTextContent(
      "No limite com esta empresa para esta vaga: já tem 3 em 7 dias · pode voltar a partir de 09/12",
    );
    expect(badge).toHaveTextContent("somando as lojas Bar do Zé Pinheiros, Bar do Zé Moema");
    expect(screen.getByRole("button", { name: /colocar na vaga/i })).toBeDisabled();
  });

  it("'Liberar com motivo' aparece só com quem trata da liberação e repassa a linha", () => {
    const onRotationRelease = vi.fn();
    const row = item(BLOCKED);
    const { unmount } = renderList([row], { onAccept: vi.fn() });
    expect(screen.queryByRole("button", { name: "Liberar com motivo" })).not.toBeInTheDocument();
    unmount();
    renderList([row], { onAccept: vi.fn(), onRotationRelease });
    fireEvent.click(screen.getByRole("button", { name: "Liberar com motivo" }));
    expect(onRotationRelease).toHaveBeenCalledWith(row);
  });

  it("ENFORCE perto: selo âmbar e o botão continua habilitado", () => {
    renderList(
      [item(rotation({ level: "WARN", decision: "WARN", window: "LONG", long: { used: 12, withThis: 13, limit: 15, days: 30 } }))],
      { onAccept: vi.fn() },
    );
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent("Perto do limite: com esta vaga, 13 de 15 em 30 dias");
    expect(screen.getByRole("button", { name: /colocar na vaga/i })).toBeEnabled();
  });

  it("SHADOW: selo cinza 'só contando' e NADA trava", () => {
    renderList(
      [item(rotation({ mode: "SHADOW", level: "BLOCKED", decision: "BLOCK", window: "SHORT", short: { used: 3, withThis: 4, limit: 3, days: 7 } }))],
      { onAccept: vi.fn(), onRotationRelease: vi.fn() },
    );
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent(
      "Passaria do limite: com esta vaga, seriam 4 turnos em 7 dias (limite 3; só contando)",
    );
    expect(screen.getByRole("button", { name: /colocar na vaga/i })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Liberar com motivo" })).not.toBeInTheDocument();
  });

  it("liberação usada: linha habilitada, diz quem liberou", () => {
    renderList(
      [
        item(
          rotation({
            level: "BLOCKED",
            decision: "ALLOW",
            released: true,
            window: "SHORT",
            release: { extraShifts: 1, validUntil: "2026-12-10", byName: "Ana Lima", reason: "Evento fechado" },
          }),
        ),
      ],
      { onAccept: vi.fn() },
    );
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent('Liberada por Ana Lima: "Evento fechado"');
    expect(screen.getByRole("button", { name: /colocar na vaga/i })).toBeEnabled();
  });

  it("modo Escolher: quem está no limite não vira titular nem suplente", () => {
    const onToggle = vi.fn();
    renderList([item(BLOCKED)], {
      chooseMode: {
        selection: { principal: null, reserves: [null, null] },
        onToggle,
        reserveEligibleIds: new Set(["cand-1"]),
        maxReserves: 2,
        onReview: vi.fn(),
      },
    });
    const box = screen.getByRole("checkbox", { name: "Maria Souza" });
    expect(box).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(box);
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByTestId("rotation-badge")).toHaveTextContent("No limite com esta empresa");
  });
});
