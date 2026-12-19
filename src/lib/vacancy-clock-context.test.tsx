import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { VacancyClockNote, VacancyClockProvider, useVacancyClock } from "./vacancy-clock-context";

function Hora({ iso }: { iso: string }) {
  return <span data-testid="h">{useVacancyClock().time(iso)}</span>;
}

// 18:05 em Manaus = 19:05 em Brasília (22:05Z)
const iso = "2031-03-10T22:05:00.000Z";

describe("VacancyClockProvider", () => {
  it("Manaus: hora no relógio da vaga e aviso curto", () => {
    render(
      <VacancyClockProvider tzShiftMinutes={60}>
        <Hora iso={iso} />
        <VacancyClockNote />
      </VacancyClockProvider>,
    );
    expect(screen.getByTestId("h").textContent).toMatch(/18[:h]05/);
    expect(screen.getByText(/horário da cidade da vaga/i)).toBeTruthy();
  });

  it.each([[0], [undefined]])("Brasília (%s): hora de Brasília e sem aviso", (tz) => {
    render(
      <VacancyClockProvider tzShiftMinutes={tz}>
        <Hora iso={iso} />
        <VacancyClockNote />
      </VacancyClockProvider>,
    );
    expect(screen.getByTestId("h").textContent).toMatch(/19[:h]05/);
    expect(screen.queryByText(/horário da cidade da vaga/i)).toBeNull();
  });
});
