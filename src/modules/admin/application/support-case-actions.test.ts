import { describe, expect, it } from "vitest";

import type {
  SupportCaseItem,
  SupportCaseReason,
  SupportCaseStatus,
} from "../infrastructure/support-cases-api";
import { callPlan, supportCaseActions } from "./support-case-actions";
import {
  brt,
  notArrivedCaseItem,
  notArrivedReview,
  prestartNoReplyCaseItem,
  supportCaseDetail,
  supportCaseItem,
} from "./support-queue.test-fixtures";

const now = brt("2026-11-07T15:10:00");
const on = (item: SupportCaseItem) =>
  Object.entries(supportCaseActions(item, now))
    .filter(([, value]) => !!value)
    .map(([key]) => key)
    .sort();
const itemOf = (reason: SupportCaseReason, status: SupportCaseStatus = "OPEN") => {
  if (reason === "NOT_ARRIVED_REVIEW") return notArrivedCaseItem({ status });
  if (reason === "PRESTART_NO_REPLY") return prestartNoReplyCaseItem({ status });
  return supportCaseItem({ reason, status });
};

const RESCUE = ["callCompany", "close", "contact", "messages", "tools"];
const DISPUTE = ["callCompany", "contact", "decideAttendance"];
const APPROVAL = {
  requestId: "ped-1",
  version: 1,
  trigger: "CALL_OPENED",
  callReason: null,
  subjectFirstName: "Ana",
  subjectLeftAt: null,
  suggested: { name: "Bruno Alves", averageRating: 4.8, distanceInKm: 2.1 },
  deadlineAt: brt("2026-11-07T13:30:00").toISOString(),
  expiredAt: null,
};

/** As condições que o cartão da Fila tinha dentro dele: uma linha por motivo. */
const BY_REASON: Record<SupportCaseReason, string[]> = {
  NO_ONE_AVAILABLE: RESCUE,
  ALL_FAILED: RESCUE,
  QUEUE_EMPTY: RESCUE,
  DAILY_CUTOFF: RESCUE,
  NO_SHOW: RESCUE,
  NO_CANDIDATES: RESCUE,
  RESERVE_APPROVAL: RESCUE,
  ATTENDANCE_DISPUTE: DISPUTE,
  NOT_STARTED: DISPUTE,
  START_UNPROVEN: DISPUTE,
  NOT_ARRIVED_REVIEW: ["callCompany", "callFreelancer", "contact", "decideNotArrived"],
  PRESTART_NO_REPLY: ["callCompany", "callFreelancer", "close", "contact", "keep", "tools"],
};
const REASONS = Object.keys(BY_REASON) as SupportCaseReason[];

describe("supportCaseActions: o que cada caso da Fila deixa fazer", () => {
  it.each(REASONS)("%s aberto, com ou sem dono", (reason) => {
    expect(on(itemOf(reason))).toEqual([...BY_REASON[reason], "assume"].sort());
    expect(on(itemOf(reason, "IN_PROGRESS"))).toEqual(BY_REASON[reason]);
  });

  it.each(REASONS)("%s fechado não deixa fazer nada", (reason) => {
    for (const status of ["SAVED", "NOT_SAVED", "CANCELLED"] as const) {
      expect(on(itemOf(reason, status))).toEqual([]);
    }
  });

  it("aprovar em nome da empresa só com o pedido vivo", () => {
    const item = itemOf("RESERVE_APPROVAL");
    expect(supportCaseActions({ ...item, reserveApproval: APPROVAL }, now).approve).toBe(true);
    expect(supportCaseActions({ ...item, reserveApproval: null }, now).approve).toBe(false);
    expect(
      supportCaseActions({ ...itemOf("ALL_FAILED"), reserveApproval: APPROVAL }, now).approve,
    ).toBe(false);
  });

  it("manter o freelancer só enquanto ele está na vaga, sem resposta e sem decisão da empresa", () => {
    const keep = (data: Parameters<typeof prestartNoReplyCaseItem>[1]) =>
      supportCaseActions(prestartNoReplyCaseItem({}, data), now).keep;
    expect(keep({})).toBe(true);
    expect(keep({ checkStatus: "CONFIRMED" })).toBe(false);
    expect(keep({ contractorDecision: "CALL_RESERVE" })).toBe(false);
    expect(
      keep({
        freelancer: { candidacyId: "c", name: "Ana Souza", phone: null, stillChosen: false },
      }),
    ).toBe(false);
  });

  it("falta do Não chegou já decidida não se decide de novo", () => {
    const item = notArrivedCaseItem({
      notArrivedReview: notArrivedReview({ state: "CONFIRMED", canDecide: false }),
    });
    expect(supportCaseActions(item, now).decideNotArrived).toBe(false);
  });

  it("sem telefone não há para quem ligar", () => {
    const item = prestartNoReplyCaseItem(
      { contractor: { contactName: null, phone: null } },
      { freelancer: { candidacyId: "c", name: "Ana Souza", phone: null, stillChosen: true } },
    );
    expect(supportCaseActions(item, now)).toMatchObject({ callCompany: null, callFreelancer: null });
  });
});

describe("callPlan: quem chamar, na ordem", () => {
  const ANA = {
    candidacyId: "cand-ana",
    name: "Ana Souza",
    phone: "5511977776666",
    role: "PRINCIPAL" as const,
    position: null,
    confirmed: false,
  };
  const BRUNO = { ...ANA, candidacyId: "cand-b", name: "Bruno Alves", role: "RESERVE" as const, position: 1 };
  const plan = (item: SupportCaseItem, people = [BRUNO, ANA]) =>
    callPlan(supportCaseDetail({ ...item, people }), now);
  const order = (item: SupportCaseItem, people?: (typeof ANA)[]) =>
    plan(item, people as never).targets.map((t) => `${t.side} ${t.name}`);

  it.each<[SupportCaseReason, string[]]>([
    ["PRESTART_NO_REPLY", ["PROVIDER Ana Souza", "COMPANY Carla Souza"]],
    ["NOT_STARTED", ["COMPANY Carla Souza", "PROVIDER Ana Souza"]],
    ["START_UNPROVEN", ["COMPANY Carla Souza", "PROVIDER Ana Souza"]],
    ["ATTENDANCE_DISPUTE", ["PROVIDER Ana Souza", "COMPANY Carla Souza"]],
    ["NOT_ARRIVED_REVIEW", ["PROVIDER Ana Souza", "COMPANY Carla Souza"]],
    ["NO_SHOW", ["COMPANY Carla Souza"]],
    ["RESERVE_APPROVAL", ["COMPANY Carla Souza"]],
    ["NO_CANDIDATES", ["COMPANY Carla Souza"]],
    ["QUEUE_EMPTY", ["COMPANY Carla Souza"]],
    ["ALL_FAILED", ["COMPANY Carla Souza"]],
    ["NO_ONE_AVAILABLE", ["COMPANY Carla Souza"]],
    ["DAILY_CUTOFF", ["COMPANY Carla Souza"]],
  ])("%s", (reason, expected) => {
    expect(order(itemOf(reason))).toEqual(expected);
  });

  it("motivo que o Admin não conhece chama a empresa, sem quebrar", () => {
    expect(order(itemOf("MOTIVO_NOVO" as SupportCaseReason))).toEqual(["COMPANY Carla Souza"]);
  });

  it("o freelancer da confirmação é o que não respondeu, e não quem está na lista da vaga", () => {
    const item = prestartNoReplyCaseItem();
    expect(order(item, [{ ...ANA, candidacyId: "outra", name: "Outra Pessoa" }])[0]).toBe(
      "PROVIDER Ana Souza",
    );
  });

  it("quem saiu da vaga não é chamado", () => {
    const item = prestartNoReplyCaseItem(
      {},
      { freelancer: { candidacyId: "c", name: "Ana Souza", phone: "119", stillChosen: false } },
    );
    expect(order(item)).toEqual(["COMPANY Carla Souza"]);
    expect(plan(item).afterwards).toBeNull();
  });

  it("sem escolhido, ou com dois na mesma vaga (não se sabe de qual é o caso), sobra a empresa", () => {
    expect(order(itemOf("NOT_STARTED"), [])).toEqual(["COMPANY Carla Souza"]);
    const two = [ANA, { ...ANA, candidacyId: "cand-2", name: "Outra Pessoa" }];
    expect(order(itemOf("NOT_STARTED"), two)).toEqual(["COMPANY Carla Souza"]);
  });

  it("a empresa sem nome de contato aparece com o nome da loja", () => {
    const item = supportCaseItem({ contractor: { contactName: null, phone: null } });
    expect(plan(item).targets[0]).toMatchObject({ name: "Bar do Zé", phone: null });
  });

  it("titular calado: o que perguntar, a mensagem pronta e o que fazer com a resposta", () => {
    const { targets, afterwards } = plan(prestartNoReplyCaseItem());
    expect(targets[0].hint).toBe("Pergunte se vai hoje às 18h.");
    expect(targets[0].message).toBe(
      "Oi, Ana! Aqui é da equipe Freela Food. Você está na vaga de Garçom no Bar do Zé, hoje às 18h. Você vai?",
    );
    expect(targets[1].hint).toBe("Só se o freelancer não for e não houver suplente.");
    expect(targets[1].message).toBe("");
    expect(afterwards).toBe(
      "Vai: “Manter o freelancer”. Não vai ou não atende: chame um suplente em “Ações da vaga”.",
    );
  });

  it.each([
    ["ele já confirmou", { checkStatus: "CONFIRMED" }],
    ["a empresa já decidiu", { contractorDecision: "CALL_RESERVE" }],
  ])("%s: não há o que perguntar, nem botão para mandar tocar", (_, data) => {
    const item = prestartNoReplyCaseItem({}, data);
    expect(supportCaseActions(item, now).keep).toBe(false);
    const { targets, afterwards } = plan(item);
    expect(targets.map((t) => [t.side, t.hint, t.message])).toEqual([
      ["PROVIDER", null, ""],
      ["COMPANY", null, ""],
    ]);
    expect(targets[0].phone).toBe("5511977776666");
    expect(afterwards).toBeNull();
  });

  it("quem não apareceu: diz onde está o telefone, que a lista não traz", () => {
    expect(plan(itemOf("NO_SHOW")).afterwards).toBe(
      "O telefone de quem não apareceu está em “Ações da vaga”. Confira o nome: outra pessoa pode ter entrado no lugar.",
    );
    // Lá só há telefone de quem tem telefone no cadastro.
    expect(plan(itemOf("NO_SHOW"), [{ ...ANA, phone: null as never }]).afterwards).toBeNull();
    expect(plan(itemOf("ALL_FAILED")).afterwards).toBeNull();
  });

  it.each(["NOT_STARTED", "START_UNPROVEN"] as const)("%s: as duas mensagens prontas", (reason) => {
    const { targets, afterwards } = plan(itemOf(reason));
    expect(targets.map((t) => t.message)).toEqual([
      "Oi, Carla! Aqui é da equipe Freela Food. Ana Souza foi trabalhar de Garçom em 07/11? O pagamento está parado esperando essa resposta.",
      "Oi, Ana! Aqui é da equipe Freela Food. Você foi ao serviço de Garçom no Bar do Zé em 07/11?",
    ]);
    expect(afterwards).toBe("Com a resposta, decida em Presença, nesta página.");
  });

  it("na contestação a empresa já respondeu: a mensagem dela vai em branco", () => {
    const { targets } = plan(itemOf("ATTENDANCE_DISPUTE"));
    expect(targets[0].message).toContain("Você foi ao serviço de Garçom");
    expect(targets[1].message).toBe("");
  });

  it("nome que falta não deixa buraco na mensagem", () => {
    const base = itemOf("NOT_STARTED");
    const { targets } = plan(
      {
        ...base,
        contractor: { contactName: null, phone: "11999990000" },
        vacancy: { ...base.vacancy, companyName: null },
      },
      [{ ...ANA, name: null as never }],
    );
    expect(targets.map((t) => t.message)).toEqual([
      "Oi! Aqui é da equipe Freela Food. O freelancer foi trabalhar de Garçom em 07/11? O pagamento está parado esperando essa resposta.",
      "Oi! Aqui é da equipe Freela Food. Você foi ao serviço de Garçom em 07/11?",
    ]);
  });

  it("em Manaus, o dia e a hora são os da cidade da vaga", () => {
    const item = prestartNoReplyCaseItem({
      startTime: brt("2026-11-07T23:30:00").toISOString(),
      tzShiftMinutes: 60,
    });
    expect(plan(item).targets[0].hint).toBe("Pergunte se vai hoje às 23h30.");
  });
});
