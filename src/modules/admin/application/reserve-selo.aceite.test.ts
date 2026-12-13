import { describe, expect, it } from "vitest";

import { aceiteDaLinha } from "./reserve-selo";
import type { VacancyReserveItem } from "../infrastructure/admin-api";

const linha = (extra: Partial<VacancyReserveItem> = {}): VacancyReserveItem => ({
  candidacyId: "c-bia",
  name: "Bia Lima",
  reserveId: "r-bia",
  position: 1,
  status: "HELD",
  designatedBy: "CONTRACTOR",
  ...extra,
});

describe('aceiteDaLinha (suplentes F3: "Aceito ser suplente" no admin)', () => {
  it("API sem o campo (chave da F3 desligada ou API antiga): não diz nada", () => {
    expect(aceiteDaLinha(linha())).toBeNull();
  });

  it("aceitou: selo verde com dia e hora de Brasília e o que isso muda", () => {
    // 17:32 UTC = 14:32 em Brasília.
    const a = aceiteDaLinha(linha({ consentGivenAt: "2026-12-12T17:32:00.000Z" }));
    expect(a).toEqual({
      aceitou: true,
      texto: "Aceitou ser suplente em 12/12 às 14:32: se o titular sair com a vaga paga, pode assumir sozinho",
      pronto: null,
    });
  });

  it("ainda não aceitou (campo nulo): selo cinza, precisa ser chamado", () => {
    const a = aceiteDaLinha(linha({ consentGivenAt: null }));
    expect(a?.aceitou).toBe(false);
    expect(a?.texto).toBe("Ainda não aceitou ser suplente: se o titular sair, precisa ser chamado");
  });

  it('mostra também quando disse "Estou pronto"', () => {
    const a = aceiteDaLinha(
      linha({ consentGivenAt: "2026-12-12T17:32:00.000Z", readyAt: "2026-12-13T09:05:00.000Z" }),
    );
    expect(a?.pronto).toBe('Disse "Estou pronto" em 13/12 às 06:05');
  });

  it("suplente já chamado (OFFERED) tem o selo próprio: nada aqui", () => {
    expect(
      aceiteDaLinha(linha({ status: "OFFERED", consentGivenAt: "2026-12-12T17:32:00.000Z" })),
    ).toBeNull();
  });

  it("data ilegível não quebra a tela", () => {
    expect(aceiteDaLinha(linha({ consentGivenAt: "lixo" }))?.texto).toBe(
      "Aceitou ser suplente: se o titular sair com a vaga paga, pode assumir sozinho",
    );
  });
});
