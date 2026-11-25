import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const hook = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/modules/admin/application/use-selection-round", () => ({
  useVacancySelectionRound: () => ({ data: hook.data, error: null, isError: false, isFetching: false, refetch: vi.fn() }),
}));
vi.mock("./release-list-dialog", () => ({ ReleaseListDialog: () => null }));

import { VacancySelectionRoundSection } from "./vacancy-selection-round-section";

const ROUND = {
  id: "r1",
  stage: "AVAILABILITY",
  phase: "ASKING",
  band: "A",
  preselectionSize: 3,
  windowClosedAt: "2026-11-24T12:00:00.000Z",
  availabilityDeadlineAt: "2026-11-24T13:00:00.000Z",
  optionsSentAt: null,
  contractorDeadlineAt: null,
  otherNamesUsed: 0,
  otherNamesMax: 2,
  closedAt: null,
  closedReason: null,
  closedByKind: null,
  waitlistBuiltAt: null,
  waitlistEndedAt: null,
};

function person(over: object) {
  return {
    candidacyId: "c1",
    position: 1,
    batch: 1,
    name: "Carla Mendes",
    rankReason: null,
    workedHereCount: 0,
    situation: "ASKED",
    reservePosition: null,
    waitlistPosition: null,
    answer: null,
    askedAt: "2026-11-24T12:00:00.000Z",
    answerDeadlineAt: "2026-11-24T13:00:00.000Z",
    answeredAt: null,
    answeredVia: null,
    ...over,
  };
}

const rot = (mode: "SHADOW" | "ENFORCE", level: "OK" | "WARN") => ({
  mode,
  level,
  decision: level === "WARN" ? "WARN" : "ALLOW",
  window: "LONG",
  short: { used: 0, withThis: 1, limit: 3, days: 7 },
  long: { used: 12, withThis: 13, limit: 15, days: 30 },
  employerGroup: null,
  release: null,
  released: false,
  availableFrom: null,
});

describe("VacancySelectionRoundSection: rodízio (F3, A4)", () => {
  it("sem rotation nem rotationOut (chave desligada): a rodada é a de sempre", () => {
    hook.data = { round: ROUND, people: [person({})] };
    render(<VacancySelectionRoundSection vacancyId="v1" />);
    expect(screen.queryByTestId("rotation-column")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rotation-out")).not.toBeInTheDocument();
    expect(screen.getByText("Carla Mendes")).toBeInTheDocument();
  });

  it("mostra 'Rodízio: 13 de 15 em 30 dias' na pessoa e o bloco 'Ficaram de fora' com a liberação", () => {
    hook.data = {
      round: ROUND,
      people: [person({ rotation: rot("ENFORCE", "WARN") })],
      rotationOut: [
        { name: "Maria Souza", window: "LONG", used: 15, limit: 15, days: 30, availableFrom: "2026-12-12", release: null },
        {
          name: "Dani Prado",
          window: "SHORT",
          used: 3,
          limit: 3,
          days: 7,
          availableFrom: null,
          release: { byName: "Ana Lima", reason: "Evento fechado", validUntil: "2026-12-10" },
        },
      ],
    };
    render(<VacancySelectionRoundSection vacancyId="v1" />);
    expect(screen.getByTestId("rotation-column")).toHaveTextContent("Rodízio: 13 de 15 em 30 dias");
    const out = screen.getByTestId("rotation-out");
    expect(out).toHaveTextContent("Ficaram de fora (2)");
    expect(out).toHaveTextContent("Maria Souza · no limite (15 de 15 em 30 dias) · volta a partir de 12/12");
    expect(out).toHaveTextContent('Liberada por Ana Lima: "Evento fechado"');
  });

  it("no modo só contando o bloco diz 'Teriam ficado de fora'", () => {
    hook.data = {
      round: ROUND,
      people: [person({ rotation: rot("SHADOW", "OK") })],
      rotationOut: [{ name: "Maria Souza", window: "LONG", used: 15, limit: 15, days: 30, availableFrom: null, release: null }],
    };
    render(<VacancySelectionRoundSection vacancyId="v1" />);
    expect(screen.getByTestId("rotation-out")).toHaveTextContent("Teriam ficado de fora (1)");
  });
});
