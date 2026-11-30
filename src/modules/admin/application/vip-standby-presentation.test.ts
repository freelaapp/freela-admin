import { describe, expect, it } from "vitest";
import type { VipMemberActivity } from "../infrastructure/freela-vip-api";
import {
  validateInactivityDays,
  vipActivityByProvider,
  vipActivitySummary,
  vipStandbyConfigStatus,
  vipWaitingLabel,
} from "./vip-standby-presentation";
import { canRemoveGroupStore, vipGroupStoreRows, vipRemoveStoreConfirm } from "./vip-groups-presentation";

const item = (id: string, show: boolean) => ({
  providerGlobalId: id, idleDays: show ? 40 : 3, lastServiceAt: null, showNotice: show,
  text: show ? "Sem serviço há 40 dias" : "", calculation: "conta", source: "fonte",
});

describe("aviso de inatividade", () => {
  it("chave desligada: nenhum aviso e nenhum resumo", () => {
    const off: VipMemberActivity = { enabled: false, thresholdDays: null, items: [item("a", true)] };
    expect(vipActivityByProvider(off).size).toBe(0);
    expect(vipActivitySummary(off)).toBeNull();
    expect(vipActivitySummary(undefined)).toBeNull();
  });

  it("ligada: resume só quem passou do limite e diz que ninguém sai sozinho", () => {
    const on: VipMemberActivity = { enabled: true, thresholdDays: 30, items: [item("a", true), item("b", false), item("c", true)] };
    expect(vipActivityByProvider(on).get("a")?.showNotice).toBe(true);
    expect(vipActivitySummary(on)).toBe(
      "2 pessoas estão sem serviço há 30 dias ou mais. É só um aviso: ninguém sai da lista sozinho.",
    );
    const one: VipMemberActivity = { enabled: true, thresholdDays: 30, items: [item("a", true)] };
    expect(vipActivitySummary(one)).toContain("1 pessoa está");
  });

  it("valida os dias: inteiro de 1 a 365", () => {
    expect(validateInactivityDays(" 30 ")).toEqual({ value: 30, error: null });
    expect(validateInactivityDays("0").error).toMatch(/entre 1 e 365/);
    expect(validateInactivityDays("366").error).toMatch(/entre 1 e 365/);
    expect(validateInactivityDays("3,5").error).toMatch(/só números/);
    expect(validateInactivityDays("").value).toBeNull();
  });

  it("textos de apoio", () => {
    expect(vipWaitingLabel(0)).toBe("entrou hoje");
    expect(vipWaitingLabel(1)).toBe("espera há 1 dia");
    expect(vipWaitingLabel(5)).toBe("espera há 5 dias");
    expect(vipStandbyConfigStatus({ enabled: false, persisted: false })).toContain("desligados");
    expect(vipStandbyConfigStatus({ enabled: true, persisted: true })).toBe("Stand-by e aviso ligados.");
  });
});

describe("lojas de um grupo já criado", () => {
  it("monta a lista com o nome e a principal primeiro", () => {
    const rows = vipGroupStoreRows(["s1", "s2", "s9"], [
      { contractorUserId: "s1", storeName: "Loja A" },
      { contractorUserId: "s2", storeName: "Loja B" },
    ]);
    expect(rows).toEqual([
      { id: "s1", name: "Loja A", isPrimary: true },
      { id: "s2", name: "Loja B", isPrimary: false },
      { id: "s9", name: "Loja", isPrimary: false },
    ]);
  });

  it("o grupo nunca fica sem loja", () => {
    expect(canRemoveGroupStore(1)).toBe(false);
    expect(canRemoveGroupStore(2)).toBe(true);
  });

  it("a confirmação avisa quando sai a loja principal", () => {
    expect(vipRemoveStoreConfirm("Loja A", false)).not.toMatch(/principal/);
    expect(vipRemoveStoreConfirm("Loja A", true)).toMatch(/loja principal/);
  });
});
