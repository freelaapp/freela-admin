import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => http }));

import {
  CASE_SUBJECT_NUMBERS,
  caseChoice,
  caseCounts,
  caseDetail,
  caseItem,
  caseSignal,
  caseStage,
} from "../application/cases.test-fixtures";
import {
  addCaseNote,
  assumeCase,
  decideCase,
  getCase,
  getCaseCounts,
  listCases,
  registerCaseContact,
} from "./cases-api";

const meta = { total: 2, nextCursor: "c2", limit: 50, readAt: "2026-12-29T17:05:00.000Z" };
const answer = (data: unknown) => http.get.mockResolvedValue({ data: { data } });
const params = {
  tab: "TO_DO" as const,
  group: null,
  topic: null,
  owner: null,
  legacy: false,
  closedBy: null,
  companyUserId: null,
  cityId: null,
  from: null,
  to: null,
};

describe("cases-api", () => {
  beforeEach(() => http.get.mockReset());

  it("manda só o que está ligado", async () => {
    answer({ items: [], meta, sources: [] });
    await listCases({ filters: { ...params, legacy: true, group: "MONEY" }, q: "", cursor: null });
    expect(http.get).toHaveBeenCalledWith("/cases", {
      params: { tab: "TO_DO", group: "MONEY", legacy: "true", limit: 50 },
      signal: undefined,
    });
  });

  it("a pergunta vai junto com o assunto", async () => {
    answer({ items: [], meta, sources: [] });
    const filters = { ...params, group: "PENALTY" as const, topic: "DISAGREES" as const };
    await listCases({ filters, q: "", cursor: null });
    expect(http.get.mock.calls[0][1].params).toEqual({
      tab: "TO_DO",
      group: "PENALTY",
      topic: "DISAGREES",
      limit: 50,
    });
  });

  it("na busca, manda só a busca", async () => {
    answer({ items: [], meta, sources: [] });
    const filters = { ...params, group: "MONEY" as const, topic: "NOTE" as const };
    await listCases({ filters, q: "ana", cursor: "c2" });
    expect(http.get.mock.calls[0][1].params).toEqual({ q: "ana", cursor: "c2", limit: 50 });
  });

  it("item ilegível é contado e não some calado", async () => {
    answer({ items: [caseItem(), { id: "torto" }], meta, sources: [] });
    const page = await listCases({ filters: params, q: "", cursor: null });
    expect(page.items.map((i) => i.id)).toEqual(["caso-1"]);
    expect(page.unreadable).toBe(1);
    expect(page.meta.total).toBe(2);
  });

  it("campo que não muda dinheiro e falta vira nulo", async () => {
    const { vacancy, waiting, closed, ...item } = caseItem();
    void [vacancy, waiting, closed];
    answer({ items: [item], meta });
    const page = await listCases({ filters: params, q: "", cursor: null });
    expect(page.items[0]).toMatchObject({ vacancy: null, waiting: null, closed: null });
    expect(page.sources).toEqual([]);
  });

  it("uma fonte estranha não apaga o aviso das outras, na lista e no caso", async () => {
    const stale = { source: "WITHDRAWAL", state: "STALE", lastOkAt: null, label: "Saque parado." };
    const fresh = { source: "REPORT", state: "DELAYED", lastOkAt: null, label: "Denúncia atrasada." };
    const sources = [stale, fresh, { source: "torta" }];
    const read = [stale, { ...fresh, state: "STALE" }];
    answer({ items: [], meta, sources });
    expect((await listCases({ filters: params, q: "", cursor: null })).sources).toEqual(read);
    answer(caseDetail({ sources: sources as never }));
    expect((await getCase("caso-1")).sources).toEqual(read);
  });

  it("lê os números, com o recorte de casos novos", async () => {
    answer(caseCounts({ newSince: 3 }));
    const counts = await getCaseCounts({ since: "2026-12-29T17:00:00.000Z", group: "PENALTY" });
    expect(counts.newSince).toBe(3);
    expect(http.get).toHaveBeenCalledWith("/cases/counts", {
      params: { since: "2026-12-29T17:00:00.000Z", group: "PENALTY" },
      signal: undefined,
    });
  });

  it("casos novos também se contam por pergunta", async () => {
    answer(caseCounts());
    await getCaseCounts({ since: "2026-12-29T17:00:00.000Z", group: "PENALTY", topic: "TALK" });
    expect(http.get.mock.calls[0][1].params).toEqual({
      since: "2026-12-29T17:00:00.000Z",
      group: "PENALTY",
      topic: "TALK",
    });
  });

  it("a resposta de hoje, sem os campos novos, continua lida; ausente é nulo, nunca zero", async () => {
    const { topic, nextAction, also, waited, request, ...item } = caseItem();
    void [topic, nextAction, also, waited, request];
    answer({ items: [item], meta, sources: [] });
    const page = await listCases({ filters: params, q: "", cursor: null });
    expect(page.unreadable).toBe(0);
    expect(page.items[0]).toEqual(caseItem());

    const {
      byTopic,
      lateByGroup,
      waitingByGroup,
      watchingByGroup,
      legacyByGroup,
      visibleGroups,
      ...counts
    } = caseCounts();
    void [byTopic, lateByGroup, waitingByGroup, watchingByGroup, legacyByGroup, visibleGroups];
    answer(counts);
    expect(await getCaseCounts()).toEqual(caseCounts());
  });

  it("lê a pergunta, o que fazer agora e os números por assunto", async () => {
    const item = caseItem({
      topic: "ATTENDANCE",
      nextAction: "Ligue para os dois e decida",
      also: "Também espera conversa",
      waited: "Esperando há 10 dias",
      request: { subject: "Cadê a nota?", from: "COMPANY", name: "Rita" },
    });
    answer({ items: [item], meta, sources: [] });
    expect((await listCases({ filters: params, q: "", cursor: null })).items).toEqual([item]);
    const counts = caseCounts(CASE_SUBJECT_NUMBERS);
    answer(counts);
    expect(await getCaseCounts()).toEqual(counts);
  });

  it("campo novo fora do formato vira nulo e não esconde o caso nem os números", async () => {
    const odd = { topic: "DO_FUTURO", nextAction: "", also: 1, request: { subject: "x", from: "Y" } };
    answer({ items: [{ ...caseItem(), ...odd }], meta, sources: [] });
    const page = await listCases({ filters: params, q: "", cursor: null });
    expect(page.unreadable).toBe(0);
    expect(page.items[0]).toMatchObject({
      topic: null,
      nextAction: null,
      also: null,
      request: null,
    });

    const { TALK, ...withoutOne } = CASE_SUBJECT_NUMBERS.byTopic;
    void TALK;
    answer({ ...caseCounts(), byTopic: withoutOne, lateByGroup: 3, visibleGroups: "PENALTY" });
    expect(await getCaseCounts()).toMatchObject({
      toDo: 15,
      byTopic: null,
      lateByGroup: null,
      visibleGroups: null,
    });
  });

  it("assunto que esta tela não conhece não libera os que a pessoa não vê", async () => {
    answer({ ...caseCounts(), visibleGroups: ["PRESENCE", "DO_FUTURO", "MONEY"] });
    expect((await getCaseCounts()).visibleGroups).toEqual(["PRESENCE", "MONEY"]);
  });

  it("resposta sem o total falha em vez de virar zero", async () => {
    answer({ ...caseCounts(), toDo: undefined });
    await expect(getCaseCounts()).rejects.toThrow();
  });
});

describe("cases-api: o caso aberto", () => {
  beforeEach(() => {
    http.get.mockReset();
    http.post.mockReset();
  });

  const withToday = (today: unknown) =>
    ({
      ...caseDetail(),
      stages: [{ ...caseStage(), signals: [{ ...caseSignal(), today }] }],
    }) as unknown;
  const todayOf = async () => (await getCase("caso-1")).stages[0].signals[0].today;
  const link = { label: "Fila do suporte", path: "/fila-do-suporte?caso=fila-1" };

  it("lê o caso pelo código", async () => {
    answer(caseDetail());
    await expect(getCase("caso-1")).resolves.toMatchObject({ case: { id: "caso-1", version: 1 } });
    expect(http.get).toHaveBeenCalledWith("/cases/caso-1", { signal: undefined });
  });

  it("aviso: texto, nulo e ausente continuam três coisas diferentes", async () => {
    answer(withToday({ ...link, warning: "Outra pessoa está nesta vaga agora." }));
    expect((await todayOf())?.warning).toBe("Outra pessoa está nesta vaga agora.");
    answer(withToday({ ...link, warning: null }));
    expect((await todayOf())?.warning).toBeNull();
    answer(withToday(link));
    expect((await todayOf())?.warning).toBeUndefined();
    answer(withToday({ ...link, warning: 7 }));
    expect((await todayOf())?.warning).toBeUndefined();
  });

  it("endereço de fora do Admin não vira link", async () => {
    for (const path of ["https://exemplo.com", "//exemplo.com", "javascript:alert(1)"]) {
      answer(withToday({ label: "x", path, warning: null }));
      expect(await todayOf()).toBeNull();
    }
  });

  it("caso sem versão falha em vez de abrir pela metade", async () => {
    answer({ ...caseDetail(), case: { ...caseDetail().case, version: undefined } });
    await expect(getCase("caso-1")).rejects.toThrow();
  });

  it("pegar, contato e nota vão para as rotas certas", async () => {
    http.post.mockResolvedValue({ data: { data: caseDetail() } });
    await assumeCase("caso-1", true);
    await registerCaseContact("caso-1", { with: "COMPANY", channel: "CALL", result: "TALKED" });
    await addCaseNote("caso-1", "Falei.");
    expect(http.post.mock.calls).toEqual([
      ["/cases/caso-1/assume", { takeOver: true }],
      ["/cases/caso-1/contacts", { with: "COMPANY", channel: "CALL", result: "TALKED" }],
      ["/cases/caso-1/notes", { note: "Falei." }],
    ]);
  });

  it("gravação que valeu e veio fora do formato devolve null, e não erro", async () => {
    http.post.mockResolvedValue({ data: { data: { outra: "coisa" } } });
    await expect(addCaseNote("caso-1", "Falei.")).resolves.toBeNull();
  });
});

describe("cases-api: as opções de decisão (fatia 4b)", () => {
  beforeEach(() => {
    http.get.mockReset();
    http.post.mockReset();
  });

  const choicesOf = async (choices: unknown[]) => {
    answer(caseDetail({ stages: [{ ...caseStage(), choices: choices as never }] }));
    return (await getCase("caso-1")).stages[0].choices;
  };

  it("lê a opção inteira", async () => {
    expect(await choicesOf([caseChoice()])).toEqual([caseChoice()]);
  });

  it("opção ilegível vira opção travada, sem link, e as outras ficam", async () => {
    const { effects, ...broken } = caseChoice();
    void effects;
    const [first, second] = await choicesOf([broken, caseChoice({ choice: "ATTENDED" })]);
    expect(first).toMatchObject({
      choice: "NO_SHOW",
      enabled: false,
      disabledPath: null,
      disabledReason: "Não conseguimos calcular o que acontece. Atualize o caso.",
    });
    expect(second.enabled).toBe(true);
  });

  it.each([
    ["sem um dos textos", { effects: { ...caseChoice().effects, penalty: "" } }],
    ["com R$ no texto e sem valor", { amountInCents: null }],
  ])("opção liberada %s é travada", async (_name, over) => {
    const [option] = await choicesOf([caseChoice(over)]);
    expect(option).toMatchObject({
      enabled: false,
      disabledPath: null,
      disabledReason: "Não conseguimos calcular o que acontece. Atualize o caso.",
    });
  });

  it("opção já travada pela API guarda o motivo dela, mesmo sem textos", async () => {
    const locked = caseChoice({
      enabled: false,
      disabledReason: "Não conseguimos calcular o valor agora.",
      amountInCents: null,
      confirmLabel: "Faltou",
      effects: { money: "", penalty: "", notice: "", undo: "" },
    });
    expect(await choicesOf([locked])).toEqual([locked]);
  });

  it("opção que pede campo que a tela ainda não tem fica travada", async () => {
    const [option] = await choicesOf([caseChoice({ fields: ["CAMPO_DO_FUTURO"] })]);
    expect(option).toMatchObject({
      enabled: false,
      disabledReason: "Esta resposta ainda não se decide por aqui.",
    });
  });

  it("o campo do saque sem resposta se decide aqui", async () => {
    const retry = caseChoice({ choice: "RETRY_WITHDRAWAL", fields: ["WITHDRAWAL_NOT_SENT"] });
    expect(await choicesOf([retry])).toEqual([retry]);
  });

  it("os campos da Punição se decidem aqui, com os prazos que a API escreveu", async () => {
    const suspend = caseChoice({
      choice: "SUSPEND",
      fields: ["SUSPENSION_DAYS", "CONTACT_RESULT", "PROVIDER_SAID"],
      suspensionOptions: [
        { days: 7, label: "7 dias, até 05/01", penalty: "P.", confirmLabel: "Suspender 7" },
      ],
    });
    const lift = caseChoice({ choice: "LIFT_SUSPENSION", fields: ["LIFT_REASON"] });
    expect(await choicesOf([suspend, lift])).toEqual([suspend, lift]);
  });

  it("suspender sem prazo legível fica travado", async () => {
    for (const suspensionOptions of [[], [{ days: 7 }]]) {
      const [option] = await choicesOf([
        { ...caseChoice({ choice: "SUSPEND", fields: ["SUSPENSION_DAYS"] }), suspensionOptions },
      ]);
      expect(option).toMatchObject({ enabled: false, disabledPath: null });
      expect(option.disabledReason).toContain("Não conseguimos calcular");
    }
  });

  const body = {
    stage: "PRESENCE" as const,
    choice: "NO_SHOW",
    signalId: "sig-1",
    note: "Falei com a empresa.",
    expectedVersion: 1,
    clientDecisionId: "c-1",
    shownAmountInCents: 14915,
  };
  const reply = (data: unknown) => http.post.mockResolvedValue({ data: { data } });
  const outcome = {
    result: "CONFIRMED",
    replayed: false,
    effects: [{ ok: true, text: "A falta foi registrada." }],
    message: "A falta foi registrada.",
  };

  it("manda a decisão e lê o resultado e o caso", async () => {
    reply({ ...outcome, case: caseDetail() });
    const res = await decideCase("caso-1", body);
    expect(http.post).toHaveBeenCalledWith("/cases/caso-1/decisions", body);
    expect(res.outcome).toEqual(outcome);
    expect(res.detail?.case.id).toBe("caso-1");
  });

  it("resposta fora do formato não vira erro: o que der para ler vem", async () => {
    reply({ ...outcome, case: { torto: true } });
    expect(await decideCase("caso-1", body)).toEqual({ outcome, detail: null });
    reply({});
    expect(await decideCase("caso-1", body)).toEqual({ outcome: null, detail: null });
  });
});
