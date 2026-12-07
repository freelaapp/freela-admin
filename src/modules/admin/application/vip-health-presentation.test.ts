import { describe, expect, it } from "vitest";
import { sampleGroup, sampleOverview } from "../infrastructure/vip-health.fixtures";
import {
  badgeForCode,
  daysAgoText,
  effectiveNextAction,
  formatBrasilia,
  healthTotals,
  inviteConfirmText,
  noGroupAction,
  numRatioText,
  primaryActionFor,
  remainingAfterSend,
  sendBlockReason,
  sortGroupsByHealth,
  totalsLabel,
  defaultPhonesResultText,
} from "./vip-health-presentation";

describe("selo por código (§5)", () => {
  it.each([
    ["RECONNECT_WHATSAPP", "STOPPED"],
    ["CREATE_GROUP", "STOPPED"],
    ["RETRY_GROUP", "STOPPED"],
    ["BOT_OUT", "STOPPED"],
    ["APPLY_DETAILS", "STOPPED"],
    ["CHECK_WHATSAPP", "ACTION"],
    ["ADD_DEFAULT_PHONES", "ACTION"],
    ["CHOOSE_ROLES", "ACTION"],
    ["CALL_NEAREST", "ACTION"],
    ["WAIT_TOMORROW", "ACTION"],
    ["WIDEN_RADIUS", "ACTION"],
    ["REMOVE_PENDING", "ACTION"],
    ["SYNC_GROUP", "ACTION"],
    ["UP_TO_DATE", "OK"],
    ["CODIGO_NOVO", "ACTION"],
  ])("%s -> %s", (code, badge) => {
    expect(badgeForCode(code)).toBe(badge);
  });
});

describe("botão principal", () => {
  it("usa o texto da API; com o envio desligado, 'Chamar' vira 'Ver os mais próximos'", () => {
    expect(primaryActionFor("CALL_NEAREST", "Chamar os mais próximos (20)", true).label).toBe("Chamar os mais próximos (20)");
    expect(primaryActionFor("CALL_NEAREST", "Chamar os mais próximos (20)", false).label).toBe("Ver os mais próximos");
  });
  it("WAIT_TOMORROW e UP_TO_DATE não têm botão", () => {
    expect(primaryActionFor("WAIT_TOMORROW", "Próxima leva amanhã", true).kind).toBe("none");
    expect(primaryActionFor("UP_TO_DATE", "Em dia", true).kind).toBe("none");
  });
  it("REMOVE_PENDING abre Membros já filtrado", () => {
    const a = primaryActionFor("REMOVE_PENDING", "Tirar 2 pessoas no WhatsApp", true);
    expect([a.section, a.memberFilter]).toEqual(["membros", "REMOVE_PENDING"]);
  });
  it("código desconhecido vira botão que só abre o grupo", () => {
    expect(primaryActionFor("NOVO", "Fazer algo", true).kind).toBe("goto");
  });
  it("WhatsApp fora ganha de qualquer ação do grupo (também em loja sem grupo)", () => {
    expect(effectiveNextAction(sampleGroup(), false).code).toBe("RECONNECT_WHATSAPP");
    expect(effectiveNextAction(sampleGroup(), null).code).toBe("CALL_NEAREST");
    expect(noGroupAction(false).code).toBe("RECONNECT_WHATSAPP");
    expect(noGroupAction(null).code).toBe("CHECK_WHATSAPP");
    expect(noGroupAction(true).code).toBe("CREATE_GROUP");
  });
});

describe("ordem e totais", () => {
  const g = (id: string, code: string) => sampleGroup({ groupId: id, nextAction: { code, label: code, also: [] } });
  it("✗ Parado, depois ! Precisa de ação, depois ✓ Em dia; empate mantém a ordem", () => {
    const sorted = sortGroupsByHealth([g("a", "UP_TO_DATE"), g("b", "CALL_NEAREST"), g("c", "BOT_OUT"), g("d", "SYNC_GROUP")]);
    expect(sorted.map((x) => x.groupId)).toEqual(["c", "b", "d", "a"]);
  });
  it("totais: lojas sem grupo contam como paradas; WhatsApp fora para todos", () => {
    const ov = sampleOverview({ groups: [g("a", "UP_TO_DATE"), g("b", "CALL_NEAREST")], premiumStoresWithoutGroup: [{ contractorUserId: "x", storeName: "X" }] });
    expect(healthTotals(ov)).toEqual({ groups: 3, stopped: 1, action: 1, ok: 1 });
    expect(totalsLabel(healthTotals(ov))).toBe("3 grupos · 1 parado · 1 precisa de ação · 1 em dia");
    expect(healthTotals({ ...ov, whatsapp: { ...ov.whatsapp, connected: false } })).toEqual({ groups: 3, stopped: 3, action: 0, ok: 0 });
  });
});

describe("números e datas", () => {
  it("numRatioText mostra numerador, denominador e %", () => {
    expect(numRatioText(sampleGroup().vipFill30d)).toBe("0 de 18 (0%)");
    expect(numRatioText({ value: 0.4, numerator: 4, denominator: 10, how: "", source: "" })).toBe("4 de 10 (40%)");
  });
  it("horário sempre de Brasília (02:00Z ainda é o dia anterior em SP)", () => {
    expect(formatBrasilia("2026-12-08T02:00:00.000Z")).toContain("07/12/2026");
    expect(formatBrasilia("2026-12-08T02:00:00.000Z")).toContain("23:00");
    expect(formatBrasilia(null)).toBe("—");
  });
  it("daysAgoText", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    expect(daysAgoText("2026-12-04T12:00:00Z", now)).toBe("há 3 dias");
    expect(daysAgoText("2026-12-07T08:00:00Z", now)).toBe("hoje");
  });
});

describe("Chamar os mais próximos", () => {
  it("só bloqueia o envio com WhatsApp fora (null não é fora) ou sem ninguém marcado", () => {
    expect(sendBlockReason({ connected: false, selected: 5 })).toMatch(/desconectado/);
    expect(sendBlockReason({ connected: null, selected: 5 })).toBeNull();
    expect(sendBlockReason({ connected: true, selected: 0 })).toMatch(/Marque/);
  });
  it("conta o que sobra do teto depois do envio", () => {
    expect(remainingAfterSend({ dailyCap: 20, sentToday: 0 }, 19)).toBe(1);
    expect(inviteConfirmText("VIP Spoleto", 1)).toContain("hoje ainda cabe 1 convite");
  });
});

describe("defaultPhonesResultText", () => {
  it("diz quantos entraram, quem ainda não aparece e o erro do WhatsApp", () => {
    expect(defaultPhonesResultText({ added: 1, notAdded: [], error: null })).toBe("1 número entrou no grupo.");
    expect(defaultPhonesResultText({ added: 0, notAdded: ["(11) 9****-1234"], error: "falhou" })).toContain("pode ter recebido só o convite");
    expect(defaultPhonesResultText({ added: 0, notAdded: [], error: "falhou" })).toContain("O WhatsApp respondeu: falhou");
    expect(defaultPhonesResultText({ added: 0, notAdded: [] })).toBe("Nenhum número padrão estava faltando.");
  });
});
