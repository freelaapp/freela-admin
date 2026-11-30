import { describe, expect, it } from "vitest";
import {
  validateMinutes,
  vipPriorityConfigStatus,
  vipPriorityExplanation,
  vipWindowLine,
} from "./vip-priority-presentation";
import type { VipWindowView } from "../infrastructure/vip-priority-api";

const view = (over: Partial<VipWindowView>): VipWindowView => ({
  enabled: true, status: "OPEN", vipOnly: true, vipUntil: "2026-12-01T15:30:00.000Z",
  releasedAt: null, releaseReason: null, releasedByName: null, canRelease: true, ...over,
});

describe("janela VIP no Admin", () => {
  it("valida minutos inteiros de 0 até o limite", () => {
    expect(validateMinutes("30", 720)).toEqual({ value: 30, error: null });
    expect(validateMinutes("0", 720).value).toBe(0);
    expect(validateMinutes("721", 720).error).toMatch(/entre 0 e 720/);
    expect(validateMinutes("1,5", 720).value).toBeNull();
    expect(validateMinutes("", 720).value).toBeNull();
  });

  it("a frase diz o que cada número é", () => {
    const t = vipPriorityExplanation(30, 60);
    expect(t).toContain("30 minutos só no grupo VIP");
    expect(t).toContain("menos de 60 minutos para o início");
    expect(t).toContain("o que vier primeiro");
    expect(vipPriorityExplanation(null, null)).toContain("N minutos");
  });

  it("avisa quando a chave está desligada", () => {
    expect(vipPriorityConfigStatus({ enabled: true, persisted: true })).toBe("Janela do grupo VIP ligada.");
    expect(vipPriorityConfigStatus({ enabled: false, persisted: false })).toContain("30 e 60 minutos");
  });

  it("linha da vaga: em janela, liberada pela equipe, liberada pelo tempo, chave desligada", () => {
    expect(vipWindowLine(view({}))).toMatch(/^Só no grupo VIP até .+; depois sai para todos\.$/);
    expect(vipWindowLine(view({ vipOnly: false, releasedAt: "2026-12-01T15:10:00.000Z", releaseReason: "ADMIN", releasedByName: "Rebeca" })))
      .toMatch(/Liberada para todos em .+ por Rebeca \(liberada pela equipe\)\./);
    expect(vipWindowLine(view({ vipOnly: false, releasedAt: "2026-12-01T15:30:00.000Z", releaseReason: "WINDOW_END" })))
      .toContain("fim da janela do grupo VIP");
    expect(vipWindowLine(view({ enabled: false }))).toBeNull();
    expect(vipWindowLine(view({ vipOnly: false }))).toBeNull();
    expect(vipWindowLine(null)).toBeNull();
  });
});
