import { describe, expect, it } from "vitest";
import { sampleGroup, sampleOverview } from "../infrastructure/vip-health.fixtures";
import {
  autoRemoveHomeLine,
  autoRemoveNotice,
  badgeForCode,
  HEALTH_BADGE_META,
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
  historyActionLabel,
  isGroupPaused,
  pausedBannerText,
  sectionForCode,
  adhesionPeopleText,
  sortMembersByAdhesion,
  resendAllLeftOut,
  resendAllNobodyText,
  resendAllRunningText,
  resendAllStartedText,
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
    expect(healthTotals(ov)).toEqual({ groups: 3, stopped: 1, action: 1, ok: 1, paused: 0 });
    expect(totalsLabel(healthTotals(ov))).toBe("3 grupos · 1 parado · 1 precisa de ação · 1 em dia");
    expect(healthTotals({ ...ov, whatsapp: { ...ov.whatsapp, connected: false } })).toEqual({ groups: 3, stopped: 3, action: 0, ok: 0, paused: 0 });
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

describe("grupo pausado (loja fora do Premium)", () => {
  const paused = (over = {}) => sampleGroup({ paused: true, pausedSince: "2026-12-14T23:05:00.000Z", nextAction: { code: "PAUSED", label: "Pausado: loja fora do Premium", also: [] }, ...over });

  it("PAUSED tem selo cinza 'Pausado', sem botão, e abre Lojas", () => {
    expect(badgeForCode("PAUSED")).toBe("PAUSED");
    expect(HEALTH_BADGE_META.PAUSED).toMatchObject({ label: "Pausado", variant: "muted" });
    expect(primaryActionFor("PAUSED", "Pausado: loja fora do Premium", true).kind).toBe("none");
    expect(sectionForCode("PAUSED")).toBe("lojas");
  });

  it("pausado ganha de WhatsApp fora, vai para o fim da fila e não conta como parado nem como ação", () => {
    expect(effectiveNextAction(paused(), false).code).toBe("PAUSED");
    expect(isGroupPaused(sampleGroup())).toBe(false);
    expect(isGroupPaused(paused())).toBe(true);
    const ov = sampleOverview({ groups: [paused({ groupId: "p" }), sampleGroup({ groupId: "a" })] });
    expect(sortGroupsByHealth(ov.groups).map((g) => g.groupId)).toEqual(["a", "p"]);
    expect(healthTotals({ ...ov, whatsapp: { ...ov.whatsapp, connected: false } })).toEqual({ groups: 2, stopped: 1, action: 0, ok: 0, paused: 1 });
    expect(totalsLabel(healthTotals(ov))).toBe("2 grupos · 0 parados · 1 precisa de ação · 0 em dia · 1 pausado");
  });

  it("faixa em horário de Brasília e sem data quando a API não sabe", () => {
    expect(pausedBannerText("2026-12-14T23:05:00.000Z")).toBe("Pausado: loja fora do Premium (desde 14/12 20:05)");
    expect(pausedBannerText("2026-12-15T02:30:00.000Z")).toBe("Pausado: loja fora do Premium (desde 14/12 23:30)");
    expect(pausedBannerText(null)).toBe("Pausado: loja fora do Premium");
    expect(pausedBannerText(undefined)).toBe("Pausado: loja fora do Premium");
  });

  it("histórico traduz PLAN_LOST e PLAN_REGAINED", () => {
    expect(historyActionLabel("PLAN_LOST")).toBe("Saiu do Premium");
    expect(historyActionLabel("PLAN_REGAINED")).toBe("Voltou ao Premium");
    expect(historyActionLabel("OUTRA_NOVA")).toBe("OUTRA_NOVA");
  });
});

describe("saída automática: o que a tela diz", () => {
  const who = (n: number) => Array.from({ length: n }, (_, i) => ({ providerGlobalId: `p${i}`, name: `P${i}`, reason: "x" }));

  it("desligada: a prévia de quem sairia; ligada: quem sai na próxima conferência", () => {
    expect(autoRemoveNotice({ enabled: false, leaving: who(2) }, 4.5)).toEqual({
      title: "Saída automática desligada",
      text: "Ninguém sai sozinho. A regra tira do grupo quem falta a uma vaga ou fica com a média de avaliação abaixo de 4,5 (a nota mínima do grupo). Se ligar, 2 pessoas saem agora:",
    });
    expect(autoRemoveNotice({ enabled: false, leaving: [] }, 4.5).text).toMatch(/Se ligar, ninguém sai agora\.$/);
    expect(autoRemoveNotice({ enabled: true, leaving: who(1) }, 4.5).text).toMatch(/a cada 10 minutos\. Saem na próxima conferência:$/);
    expect(autoRemoveNotice({ enabled: true, leaving: [] }, 4.5).text).toMatch(/Ninguém se enquadra agora\.$/);
  });

  it("não leu: diz que não deu para ver, nunca 'ninguém'; sem nota mínima, fala só da falta", () => {
    expect(autoRemoveNotice({ enabled: false, leaving: null }, 4.5).text).toMatch(/Não deu para ver quem sairia agora\.$/);
    expect(autoRemoveNotice({ enabled: true, leaving: [] }, 0).text).not.toMatch(/média/);
  });

  it("tela inicial: soma dos grupos; API antiga e 'ligada sem ninguém' não mostram nada", () => {
    expect(autoRemoveHomeLine(undefined)).toBeNull();
    expect(autoRemoveHomeLine({ enabled: true, leavingNow: 0 })).toBeNull();
    expect(autoRemoveHomeLine({ enabled: true, leavingNow: 2 })).toBe("Saída automática ligada: 2 pessoas saem na próxima conferência.");
    expect(autoRemoveHomeLine({ enabled: false, leavingNow: 1 })).toMatch(/1 pessoa sairia agora/);
    expect(autoRemoveHomeLine({ enabled: false, leavingNow: null })).toBe("Saída automática desligada.");
  });
});

describe("reenvio do convite para todos: textos", () => {
  const r = { running: null, eligible: 1, tooRecent: 0, maxedOut: 0, blocked: 0, leftToday: 3, dailyCap: 20, perHour: 6, minDays: 1, maxInvites: 3, daysNeeded: 1, waitingTomorrow: false };

  it("só lista quem fica de fora com número maior que zero, no singular e no plural", () => {
    expect(resendAllLeftOut(r)).toEqual([]);
    expect(resendAllLeftOut({ ...r, tooRecent: 1, maxedOut: 1 })).toEqual(["1 pessoa convidada há menos de 1 dia", "1 pessoa que já recebeu 3 convites"]);
    expect(resendAllLeftOut({ ...r, blocked: 2 })[0]).toMatch(/^2 pessoas que não podem receber/);
  });

  it("ninguém para reenviar: a linha só existe se alguém ficou de fora", () => {
    expect(resendAllNobodyText({ ...r, eligible: 0 })).toBeNull();
    expect(resendAllNobodyText({ ...r, eligible: 0, maxedOut: 2 })).toBe("Ninguém para reenviar agora: 2 pessoas que já receberam 3 convites.");
    expect(resendAllNobodyText({ ...r, maxedOut: 2 })).toBeNull();
  });

  it("situação e resultado concordam em número", () => {
    expect(resendAllRunningText({ ...r, running: { startedAt: "x", startedBy: null, sent: 1 } })).toBe("Reenvio em andamento: 1 enviado, falta 1.");
    expect(resendAllStartedText({ sentNow: 1, remaining: 0, daysNeeded: 1 })).toBe("1 convite saiu agora. Ninguém falta.");
    expect(resendAllStartedText({ sentNow: 6, remaining: 1, daysNeeded: 1 })).toBe("6 convites saíram agora. Falta 1, que sai aos poucos em até 1 dia.");
  });

  it("o histórico tem rótulo para as 3 ações novas", () => {
    for (const a of ["RESEND_ALL", "RESEND_ALL_STOP", "RESEND_ALL_DONE"]) expect(historyActionLabel(a)).not.toBe(a);
  });
});

describe("adesão ao VIP: ordem da lista", () => {
  const ad = (posted: number, applied: number) => ({ since: "2026-12-01T00:00:00Z", until: null, posted, applied, approved: 0, worked: 0 });
  const list = [
    { n: "sem número", adhesion: null },
    { n: "antiga" },
    { n: "50% de 10", adhesion: ad(10, 5) },
    { n: "50% de 4", adhesion: ad(4, 2) },
    { n: "100%", adhesion: ad(3, 3) },
    { n: "zero de 8", adhesion: ad(8, 0) },
    { n: "sem vaga", adhesion: ad(0, 0) },
  ];
  const names = (o: "ENTRY" | "MOST_APPLIED" | "LEAST_APPLIED") => sortMembersByAdhesion(list, o).map((m) => m.n);

  it("como entraram: não mexe na ordem", () => {
    expect(names("ENTRY")).toEqual(list.map((m) => m.n));
  });

  it("mais candidaturas: maior proporção primeiro, empate por mais vagas vistas, sem número no fim", () => {
    expect(names("MOST_APPLIED")).toEqual(["100%", "50% de 10", "50% de 4", "zero de 8", "sem número", "antiga", "sem vaga"]);
  });

  it("menos candidaturas: menor proporção primeiro, empate por mais vagas vistas, sem número no fim", () => {
    expect(names("LEAST_APPLIED")).toEqual(["zero de 8", "50% de 10", "50% de 4", "100%", "sem número", "antiga", "sem vaga"]);
  });

  it("não altera a lista original", () => {
    const before = list.map((m) => m.n);
    names("MOST_APPLIED");
    expect(list.map((m) => m.n)).toEqual(before);
  });

  it("texto das pessoas que aderiram", () => {
    const n = { value: 0.25, numerator: 3, denominator: 12, how: "x", source: "y" };
    expect(adhesionPeopleText(n)).toBe("3 de 12 pessoas (25%)");
    expect(adhesionPeopleText({ ...n, numerator: 1, denominator: 1 })).toBe("1 de 1 pessoa (100%)");
    expect(adhesionPeopleText({ value: 7, how: "x", source: "y" })).toBe("7");
  });
});
