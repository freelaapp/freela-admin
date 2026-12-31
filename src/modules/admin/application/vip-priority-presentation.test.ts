import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  // Data fixa: sem isto o teste vence quando o dia do exemplo passa.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T15:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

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

  it("0 minutos: a vaga sai junto em todos os grupos, com prioridade na ordem dos candidatos", () => {
    const t = vipPriorityExplanation(0, 60);
    expect(t).toContain("ao mesmo tempo no grupo VIP e nos grupos da cidade");
    expect(t).toContain("na frente na ordem dos candidatos");
    expect(t).not.toContain("só no grupo VIP e depois");
  });

  it("a situação diz como a vaga sai agora, e avisa quando a chave está desligada", () => {
    expect(vipPriorityConfigStatus({ enabled: true, persisted: true, priorityWindowMinutes: 0 })).toBe(
      "A vaga sai junto em todos os grupos.",
    );
    expect(vipPriorityConfigStatus({ enabled: true, persisted: true, priorityWindowMinutes: 45 })).toBe(
      "O grupo VIP recebe a vaga 45 minutos antes dos outros.",
    );
    expect(vipPriorityConfigStatus({ enabled: false, persisted: false, priorityWindowMinutes: 0 })).toContain(
      "0 e 60 minutos",
    );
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

  it("vaga de Manaus: o prazo e a liberação saem 1 h antes, na hora de lá; sem fuso, como antes", () => {
    const agora = new Date("2026-12-01T15:00:00.000Z");
    const hora = (linha: string | null) => linha?.match(/(\d{2}):(\d{2})/)?.[0];
    const minutos = (linha: string | null) => {
      const [h, m] = (hora(linha) ?? "0:0").split(":").map(Number);
      return h * 60 + m;
    };
    const liberada = view({ vipOnly: false, releasedAt: "2026-12-01T15:10:00.000Z", releaseReason: "WINDOW_END" });
    for (const v of [view({}), liberada]) {
      expect(minutos(vipWindowLine(v, agora)) - minutos(vipWindowLine(v, agora, 60))).toBe(60);
      expect(vipWindowLine(v, agora, 0)).toBe(vipWindowLine(v, agora));
    }
  });

  it("achado 8: vaga preenchida/encerrada na janela não diz que 'depois sai para todos'; prazo vencido diz 'Saindo para todos'", () => {
    const depois = new Date("2026-12-01T18:00:00.000Z");
    expect(vipWindowLine(view({ status: "CLOSED" }), depois)).toBe(
      "Ficou só no grupo VIP (preenchida ou encerrada antes de abrir para todos).",
    );
    expect(vipWindowLine(view({ status: "CANCELLED" }), depois)).not.toContain("depois sai para todos");
    expect(vipWindowLine(view({ status: "OPEN" }), depois)).toBe("Saindo para todos…");
    // dentro do prazo, como sempre
    expect(vipWindowLine(view({ status: "OPEN" }), new Date("2026-12-01T15:00:00.000Z"))).toMatch(/^Só no grupo VIP até/);
  });
});
