import { describe, expect, it } from "vitest";

import { isDay } from "./use-admin-payments";

describe("isDay (datas do endereço de Pagamentos)", () => {
  it("aceita dia que existe, inclusive 29/02 de ano bissexto", () => {
    expect(isDay("2026-12-29")).toBe(true);
    expect(isDay("2028-02-29")).toBe(true);
  });

  it("recusa o que a API recusa: dia que não existe e outro formato", () => {
    for (const value of ["2026-02-30", "2026-02-29", "2026-04-31", "2026-13-01", "2026-00-10", "29/12/2026", ""]) {
      expect(isDay(value), value).toBe(false);
    }
  });
});
