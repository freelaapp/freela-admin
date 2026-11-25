import { describe, expect, it } from "vitest";

import {
  employerGroupOf,
  releaseTargetOfRow,
  rotationBadge,
  rotationColumnLabel,
  windowCount,
} from "./rotation-presentation";
import type { AnyRotationView, RotationInviteView, RotationView } from "../infrastructure/rotation-api";

/**
 * Achado 1 da revisão final da F3: as funções do selo recebem mais de uma forma de `rotation`.
 * - a `RotationView` da §5.3 (candidatos, rodada, suplentes do Admin);
 * - a forma mínima da porta do "Convidar compatíveis" (api-freela `rotation-invite-filter.port.ts`):
 *   números soltos, sem `level`, `short`, `long`, `employerGroup` nem `release`;
 * - a forma da EMPRESA (`rotationWarnField`), que chega aos suplentes do Admin quando o `forVacancy`
 *   falha: sem `mode`, `decision`, `used`, `short` nem `long`.
 * Nenhuma pode lançar; a que não é do Admin não mostra nada.
 */

const GROUP = {
  key: "CNPJ:11222333",
  kind: "CNPJ_ROOT",
  label: "Rede Bar do Zé",
  cnpjRoot: "11.222.333",
  stores: [{ contractorId: "c1", name: "Bar do Zé Pinheiros" }],
};

const full: RotationView = {
  mode: "ENFORCE",
  level: "BLOCKED",
  decision: "BLOCK",
  window: "SHORT",
  short: { used: 3, withThis: 4, limit: 3, days: 7 },
  long: { used: 5, withThis: 6, limit: 15, days: 30 },
  employerGroup: GROUP,
  release: null,
  released: false,
  availableFrom: "2026-12-09",
};

const port = (over: Partial<RotationInviteView>): RotationInviteView => ({
  mode: "ENFORCE",
  decision: "ALLOW",
  released: false,
  window: null,
  used: 1,
  withThis: 2,
  limit: 15,
  days: 30,
  availableFrom: null,
  ...over,
});

const company = { level: "WARN", window: "LONG", withThis: 13, limit: 15, days: 30, sumsStores: null } as unknown as AnyRotationView;

describe("windowCount à prova de forma", () => {
  it("RotationView: a janela citada (curta) ou a longa", () => {
    expect(windowCount(full)).toEqual({ used: 3, withThis: 4, limit: 3, days: 7 });
    expect(windowCount({ ...full, window: null })).toEqual({ used: 5, withThis: 6, limit: 15, days: 30 });
  });

  it("forma mínima da porta: os números soltos", () => {
    expect(windowCount(port({ window: "SHORT", used: 3, withThis: 4, limit: 3, days: 7 }))).toEqual({
      used: 3,
      withThis: 4,
      limit: 3,
      days: 7,
    });
  });

  it("forma da empresa (sem `used`), malformada ou vazia: null", () => {
    expect(windowCount(company)).toBeNull();
    expect(windowCount({ ...full, short: undefined } as unknown as AnyRotationView)).toBeNull();
    expect(windowCount(null)).toBeNull();
    expect(windowCount(undefined)).toBeNull();
  });
});

describe("rotationBadge com a forma mínima da porta (Convidar compatíveis)", () => {
  it("SHADOW + BLOCK: selo cinza, não desliga", () => {
    const b = rotationBadge(port({ mode: "SHADOW", decision: "BLOCK", window: "LONG", used: 15, withThis: 16, limit: 15 }))!;
    expect(b.tone).toBe("shadow");
    expect(b.text).toBe("Passaria do limite: com esta vaga, seriam 16 turnos em 30 dias (limite 15; só contando)");
    expect(b.disabled).toBe(false);
  });

  it("ENFORCE + BLOCK: desliga, com 'pode voltar'", () => {
    const b = rotationBadge(
      port({ decision: "BLOCK", window: "SHORT", used: 3, withThis: 4, limit: 3, days: 7, availableFrom: "2026-12-09" }),
    )!;
    expect(b.tone).toBe("blocked");
    expect(b.text).toBe("No limite com esta empresa para esta vaga: já tem 3 em 7 dias · pode voltar a partir de 09/12");
    expect(b.disabled).toBe(true);
  });

  it("ENFORCE + WARN: âmbar com a conta da API", () => {
    const b = rotationBadge(port({ decision: "WARN", window: "LONG", used: 11, withThis: 12 }))!;
    expect(b.tone).toBe("warn");
    expect(b.text).toBe("Perto do limite: com esta vaga, 12 de 15 em 30 dias");
  });

  it("ENFORCE + ALLOW, e liberação usada sem o detalhe (`release`): nada a mostrar", () => {
    expect(rotationBadge(port({}))).toBeNull();
    expect(rotationBadge(port({ released: true }))).toBeNull();
  });
});

describe("formas que não são do Admin", () => {
  it("a da empresa (sem `mode`): nada, sem lançar", () => {
    expect(() => rotationBadge(company)).not.toThrow();
    expect(rotationBadge(company)).toBeNull();
  });

  it("modo do Admin sem números: nada, sem lançar", () => {
    const broken = { mode: "ENFORCE", decision: "BLOCK", released: false, window: "SHORT" } as unknown as AnyRotationView;
    expect(rotationBadge(broken)).toBeNull();
  });
});

describe("coluna da rodada e alvo do 'Liberar com motivo'", () => {
  it("rotationColumnLabel: o texto com a RotationView; null sem números", () => {
    expect(rotationColumnLabel(full)).toBe("Rodízio: 4 de 3 em 7 dias");
    expect(rotationColumnLabel(company)).toBeNull();
  });

  it("releaseTargetOfRow: alvo com a RotationView; null com a forma mínima (sem empresa)", () => {
    expect(releaseTargetOfRow({ providerName: "Maria", providerGlobalId: "pg-1", rotation: full })).toMatchObject({
      providerGlobalId: "pg-1",
      contractorId: "c1",
      todayLine: "Hoje: 3 de 3 em 7 dias (no limite)",
    });
    expect(
      releaseTargetOfRow({ providerName: "Maria", providerGlobalId: "pg-1", rotation: port({ decision: "BLOCK", window: "SHORT" }) }),
    ).toBeNull();
    expect(releaseTargetOfRow({ providerName: "Maria", providerGlobalId: "pg-1", rotation: company })).toBeNull();
  });

  it("employerGroupOf: o grupo só quando a forma o traz", () => {
    expect(employerGroupOf(full)).toBe(GROUP);
    expect(employerGroupOf(port({}))).toBeNull();
    expect(employerGroupOf({ ...full, employerGroup: null })).toBeNull();
  });
});
