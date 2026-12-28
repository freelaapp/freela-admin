import { describe, expect, it } from "vitest";

import { diaDoFiltro } from "./service-day-filter";

describe("diaDoFiltro", () => {
  // 23/12/2026 22:30 em Brasília = 24/12 01:30 UTC: vale o dia de Brasília.
  const NOITE = Date.parse("2026-12-24T01:30:00.000Z");

  it("ontem, hoje e amanhã pelo dia de Brasília", () => {
    expect(diaDoFiltro("ontem", NOITE)).toBe("2026-12-22");
    expect(diaDoFiltro("hoje", NOITE)).toBe("2026-12-23");
    expect(diaDoFiltro("amanha", NOITE)).toBe("2026-12-24");
  });

  it("\"Hoje\" vira junto com o dia (painel aberto a noite toda)", () => {
    expect(diaDoFiltro("hoje", NOITE + 2 * 3_600_000)).toBe("2026-12-24");
  });

  it("virada do ano; data escolhida e vazio passam direto", () => {
    expect(diaDoFiltro("amanha", Date.parse("2026-12-31T15:00:00.000Z"))).toBe("2027-01-01");
    expect(diaDoFiltro("2026-11-02", NOITE)).toBe("2026-11-02");
    expect(diaDoFiltro("", NOITE)).toBe("");
  });
});
