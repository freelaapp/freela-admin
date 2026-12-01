import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import {
  brt,
  supportCaseDetail,
  supportCaseItem,
} from "./support-queue.test-fixtures";
import {
  actionLabel,
  attendanceReviewHref,
  contactsLabel,
  escalatedLabel,
  isOpenAttendanceDispute,
  countSupportCasesByDay,
  filterSupportCasesByDay,
  otherDaysNotice,
  supportCaseDay,
  updatedAgoLabel,
  groupSupportCases,
  lotGroupLabel,
  isSupportQueueDisabled,
  newsClock,
  readyMessages,
  reasonLabel,
  reserveApprovalSummary,
  statusLabel,
  whenLabel,
} from "./support-queue-presentation";

const caseItem = supportCaseItem;
const detail = supportCaseDetail;

function axios404(code: string) {
  return new AxiosError("404", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 404,
    statusText: "Not Found",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "x" } },
  });
}

describe("fila do suporte: textos da página", () => {
  it("reconhece a chave desligada (404 FEATURE_DISABLED) e só ela", () => {
    expect(isSupportQueueDisabled(axios404("FEATURE_DISABLED"))).toBe(true);
    expect(isSupportQueueDisabled(axios404("SUPPORT_CASE_NOT_FOUND"))).toBe(
      false,
    );
    expect(isSupportQueueDisabled(new Error("rede"))).toBe(false);
  });

  it("selo do motivo, com o risco no corte e a hora da configuração", () => {
    expect(reasonLabel(caseItem(), "16h30")).toBe("Ninguém aceitou o chamado");
    expect(
      reasonLabel(
        caseItem({ reason: "DAILY_CUTOFF", risk: "FIRST_ACCEPT_NO_RESERVE" }),
        "16h30",
      ),
    ).toBe("Corte das 16h30: 1º turno sem suplente");
    expect(reasonLabel(caseItem({ reason: "QUEUE_EMPTY" }), "16h30")).toBe(
      "Fila sem suplentes",
    );
  });

  it("estado: aberto, comigo, com outra pessoa e como terminou", () => {
    expect(statusLabel(caseItem(), "adm-1")).toBe("Aberto");
    const assumed = caseItem({
      status: "IN_PROGRESS",
      assignedTo: { adminId: "adm-1", name: "Bruna Lima" },
    });
    expect(statusLabel(assumed, "adm-1")).toBe("Comigo");
    expect(statusLabel(assumed, "adm-2")).toBe("Com Bruna");
    expect(
      statusLabel(
        caseItem({ status: "SAVED", closeReason: "SYSTEM_RESOLVED" }),
        "adm-1",
      ),
    ).toBe("O sistema resolveu");
    expect(
      statusLabel(
        caseItem({ status: "CANCELLED", closeReason: "VACANCY_STARTED" }),
        "adm-1",
      ),
    ).toBe("A vaga começou");
  });

  it("quando: hoje com o tempo até o início, ou o dia; e quando já começou", () => {
    expect(whenLabel(caseItem(), brt("2026-11-07T14:00:00"))).toBe(
      "hoje 18h · em 4h",
    );
    expect(whenLabel(caseItem(), brt("2026-11-06T18:00:00"))).toBe(
      "sáb 07/11, 18h · em 1 dia",
    );
    expect(whenLabel(caseItem(), brt("2026-11-07T18:10:00"))).toBe(
      "hoje 18h · começou há 10 min",
    );
  });

  it("relógio da notícia: faltam N min; vencido, atrasada há N min; sem aviso à empresa, nada", () => {
    expect(newsClock(caseItem().newsDueAt, brt("2026-11-07T14:18:00"))).toEqual(
      {
        text: "Dar notícia à empresa até 14h30 · faltam 12 min",
        late: false,
      },
    );
    expect(newsClock(caseItem().newsDueAt, brt("2026-11-07T14:33:00"))).toEqual(
      {
        text: "Notícia atrasada há 3 min",
        late: true,
      },
    );
    expect(newsClock(null, new Date())).toBeNull();
    expect(contactsLabel(0)).toBe("Contatos: nenhum");
    expect(contactsLabel(4)).toBe("Contatos: 4");
  });
});

describe("mensagens prontas A a E (Guia do suporte)", () => {
  const now = brt("2026-11-07T14:05:00");

  it("com o caso completo: os colchetes preenchidos, como no designer", () => {
    const messages = readyMessages({
      detail: detail({
        contacts: [
          {
            id: "k1",
            kind: "PROVIDER",
            candidacyId: "c-1",
            name: "João",
            channel: "CALL",
            result: "NO_ANSWER",
            note: null,
            contactedAt: "",
            recordedBy: { adminId: "a", name: "Bruna" },
          },
          {
            id: "k2",
            kind: "PROVIDER",
            candidacyId: "c-1",
            name: "João",
            channel: "WHATSAPP",
            result: "THINKING",
            note: null,
            contactedAt: "",
            recordedBy: { adminId: "a", name: "Bruna" },
          },
          {
            id: "k3",
            kind: "OTHER",
            candidacyId: null,
            name: "Maria",
            channel: "CALL",
            result: "WONT_GO",
            note: null,
            contactedAt: "",
            recordedBy: { adminId: "a", name: "Bruna" },
          },
          {
            id: "k4",
            kind: "CONTRACTOR",
            candidacyId: null,
            name: "Carla",
            channel: "CALL",
            result: "OTHER",
            note: null,
            contactedAt: "",
            recordedBy: { adminId: "a", name: "Bruna" },
          },
        ],
        people: [
          {
            candidacyId: "c-9",
            name: "João Pereira",
            phone: null,
            role: "PRINCIPAL",
            position: null,
            confirmed: true,
          },
        ],
      }),
      myName: "Bruna Lima",
      now,
      firstNewsMinutes: 30,
    });
    expect(Object.fromEntries(messages.map((m) => [m.key, m.text]))).toEqual({
      A: "Olá, Carla! Aqui é Bruna, do suporte do Freela. Já estou cuidando da sua vaga de Garçom para sáb 07/11 às 18h. Te dou notícia até 14h30.",
      B: "Carla, seguimos procurando. Já falei com 2 profissionais e estou aguardando retorno. Volto a te atualizar em 30 minutos.",
      C: "Resolvido! João vai cobrir sua vaga de sáb 07/11 às 18h. A presença já está confirmada. Os dados estão no app.",
      D: "Carla, infelizmente não conseguimos um profissional para sáb 07/11 às 18h. Estou te avisando agora para você ter tempo de se organizar. Peço desculpas. Sua vaga segue aberta no app e, se aparecer alguém, te aviso na hora.",
      E: "VAGA URGENTE – Garçom em Pinheiros, sáb 07/11 das 18h às 23h, R$ 137,28. Quem puder, responda aqui ou candidate-se pelo app: https://www.freelaservicos.com.br/freelancer/vagas/vac-1",
    });
  });

  it("sem o que o caso não sabe: colchetes para o suporte completar; sem aviso à empresa, agora + 30 min", () => {
    const messages = readyMessages({
      detail: detail({
        newsDueAt: null,
        contractor: { contactName: null, phone: null },
        payLabel: null,
        vacancy: { ...caseItem().vacancy, neighborhood: null, city: null },
      }),
      myName: null,
      now,
      firstNewsMinutes: 30,
    });
    const text = Object.fromEntries(messages.map((m) => [m.key, m.text]));
    expect(text.A).toBe(
      "Olá! Aqui é [seu nome], do suporte do Freela. Já estou cuidando da sua vaga de Garçom para sáb 07/11 às 18h. Te dou notícia até 14h35.",
    );
    // Lote 3 (QA de 04/11, achado 13): com 0 contatos, sem o "Já falei com 0 profissionais".
    expect(text.B).toBe("Estou procurando agora e te atualizo em 30 minutos.");
    const withName = readyMessages({
      detail: detail({ newsDueAt: null, contacts: [] }),
      myName: "Bruna Lima",
      now,
      firstNewsMinutes: 30,
    });
    expect(withName.find((m) => m.key === "B")?.text).toMatch(
      /^[A-ZÀ-Ú][a-zà-ú]+, estou procurando agora e te atualizo em 30 minutos\.$/,
    );
    expect(
      text.C.startsWith("Resolvido! [nome do freelancer] vai cobrir"),
    ).toBe(true);
    expect(text.E).toContain("Garçom em [bairro/cidade]");
    expect(text.E).toContain("R$ [valor]");
  });
});

describe("fila do suporte: casos do mesmo lote (fatia 6)", () => {
  const lot = { id: "lot-1", casesInLot: 3, leadCaseId: "c1", caseIds: ["c1", "c2", "c3"] };

  it("sem `lot` em nenhum caso: um bloco por caso, na mesma ordem (tela como hoje)", () => {
    const items = [supportCaseItem({ id: "a" }), supportCaseItem({ id: "b" })];
    const groups = groupSupportCases(items);
    expect(groups.map((g) => [g.lot, g.items.map((i) => i.id)])).toEqual([
      [null, ["a"]],
      [null, ["b"]],
    ]);
  });

  it("junta os casos do mesmo lote no lugar do primeiro; os outros ficam onde estão", () => {
    const items = [
      supportCaseItem({ id: "c1", reason: "DAILY_CUTOFF", lot }),
      supportCaseItem({ id: "solo" }),
      supportCaseItem({ id: "c2", reason: "DAILY_CUTOFF", lot }),
    ];
    const groups = groupSupportCases(items);
    expect(groups).toHaveLength(2);
    expect(groups[0].lot?.id).toBe("lot-1");
    expect(groups[0].items.map((i) => i.id)).toEqual(["c1", "c2"]);
    expect(groups[1].items.map((i) => i.id)).toEqual(["solo"]);
  });

  it("rótulo: 'Lote: N casos', com quantos aparecem quando o filtro esconde parte", () => {
    expect(lotGroupLabel({ casesInLot: 3 }, 3)).toBe("Lote: 3 casos");
    expect(lotGroupLabel({ casesInLot: 3 }, 2)).toBe("Lote: 3 casos (2 nesta lista)");
    expect(lotGroupLabel({ casesInLot: 1 }, 1)).toBe("Lote: 1 caso");
  });
});

describe("só o do dia (noite 17→18/11, C3)", () => {
  // Agora: quarta 18/11/2026, 10h em Brasília.
  const now = brt("2026-11-18T10:00:00");
  const at = (start: string, over: Parameters<typeof caseItem>[0] = {}) =>
    caseItem({
      id: start,
      startTime: brt(start).toISOString(),
      openedAt: brt("2026-11-17T09:00:00").toISOString(),
      ...over,
    });

  it("o dia é o do início da vaga em Brasília, não em UTC", () => {
    expect(supportCaseDay(at("2026-11-18T00:00:00"), now)).toBe("today");
    // 23h30 de Brasília = 02h30 UTC do dia seguinte: continua sendo de hoje.
    expect(supportCaseDay(at("2026-11-18T23:30:00"), now)).toBe("today");
    expect(supportCaseDay(at("2026-11-17T23:59:00"), now)).toBe("overdue");
    expect(supportCaseDay(at("2026-11-19T00:00:00"), now)).toBe("upcoming");
    expect(supportCaseDay(at("2026-12-02T18:00:00"), now)).toBe("upcoming");
    expect(supportCaseDay(at("2026-10-30T18:00:00"), now)).toBe("overdue");
  });

  it("o corte diário aberto hoje é de hoje, mesmo com a vaga de madrugada; aberto ontem segue o dia da vaga", () => {
    const dawn = {
      reason: "DAILY_CUTOFF" as const,
      risk: "NO_PRINCIPAL" as const,
    };
    expect(
      supportCaseDay(
        at("2026-11-19T06:00:00", {
          ...dawn,
          openedAt: brt("2026-11-18T16:30:00").toISOString(),
        }),
        brt("2026-11-18T17:00:00"),
      ),
    ).toBe("today");
    expect(
      supportCaseDay(
        at("2026-11-19T06:00:00", {
          ...dawn,
          openedAt: brt("2026-11-17T16:30:00").toISOString(),
        }),
        now,
      ),
    ).toBe("upcoming");
  });

  it("contadores e filtro por dia; Todos devolve a lista inteira", () => {
    const items = [
      at("2026-11-16T18:00:00"),
      at("2026-11-18T18:00:00"),
      at("2026-11-18T21:00:00"),
      at("2026-11-20T18:00:00"),
    ];
    expect(countSupportCasesByDay(items, now)).toEqual({
      today: 2,
      overdue: 1,
      upcoming: 1,
      all: 4,
    });
    expect(
      filterSupportCasesByDay(items, "today", now).map((i) => i.id),
    ).toEqual(["2026-11-18T18:00:00", "2026-11-18T21:00:00"]);
    expect(
      filterSupportCasesByDay(items, "overdue", now).map((i) => i.id),
    ).toEqual(["2026-11-16T18:00:00"]);
    expect(
      filterSupportCasesByDay(items, "upcoming", now).map((i) => i.id),
    ).toEqual(["2026-11-20T18:00:00"]);
    expect(filterSupportCasesByDay(items, "all", now)).toBe(items);
  });

  it("aviso dos casos de outros dias: nada some sem aviso", () => {
    const counts = (overdue: number, upcoming: number) => ({
      today: 1,
      overdue,
      upcoming,
      all: 1 + overdue + upcoming,
    });
    expect(otherDaysNotice(counts(0, 0))).toBeNull();
    expect(otherDaysNotice(counts(1, 0))).toBe(
      "1 caso de outros dias: 1 atrasado.",
    );
    expect(otherDaysNotice(counts(0, 2))).toBe(
      "2 casos de outros dias: 2 dos próximos dias.",
    );
    expect(otherDaysNotice(counts(2, 1))).toBe(
      "3 casos de outros dias: 2 atrasados e 1 dos próximos dias.",
    );
  });

  it("atualizado há X s, pela última resposta da API", () => {
    const t = now.getTime();
    expect(updatedAgoLabel(0, now)).toBeNull();
    expect(updatedAgoLabel(t - 2_000, now)).toBe("Atualizado agora");
    expect(updatedAgoLabel(t - 12_000, now)).toBe("Atualizado há 12 s");
    expect(updatedAgoLabel(t - 3 * 60_000, now)).toBe("Atualizado há 3 min");
    expect(updatedAgoLabel(brt("2026-11-18T08:05:00").getTime(), now)).toBe(
      "Atualizado às 8h05",
    );
  });

  it("motivo NO_CANDIDATES com selo e ação (faltava no admin)", () => {
    expect(
      reasonLabel({ reason: "NO_CANDIDATES", risk: null }, "16h30"),
    ).toBe("Ninguém se candidatou");
    expect(actionLabel("NO_CANDIDATES")).toBe("Convidar compatíveis; resgate");
  });
});

describe("fila do suporte: pedido de OK do suplente (F2, E6)", () => {
  const approval = (over: Record<string, unknown> = {}) => ({
    requestId: "q1",
    version: 2,
    trigger: "CALL_OPENED",
    callReason: "PRINCIPAL_WITHDREW",
    subjectFirstName: "Ana",
    subjectLeftAt: brt("2026-11-24T13:10:00").toISOString(),
    suggested: { name: "Bruno Alves", averageRating: 4.8, distanceInKm: 2.1 },
    deadlineAt: brt("2026-11-24T13:30:00").toISOString(),
    expiredAt: brt("2026-11-24T13:30:00").toISOString(),
    ...over,
  });
  const now = brt("2026-11-24T13:45:00");

  it("selo e ação sugerida do motivo novo", () => {
    const item = caseItem({ reason: "RESERVE_APPROVAL" });
    expect(reasonLabel(item, "16h30")).toBe(
      "Empresa não respondeu à sugestão de suplente",
    );
    expect(actionLabel("RESERVE_APPROVAL")).toBe(
      "Ligar para a empresa e registrar a resposta",
    );
  });

  it("resumo de quem saiu: saiu às, sugerido com nota e distância, prazo vencido", () => {
    const item = caseItem({
      reason: "RESERVE_APPROVAL",
      reserveApproval: approval(),
    });
    expect(reserveApprovalSummary(item, now)).toBe(
      "Ana saiu às 13h10. Sugerido: Bruno Alves (★4,8 · 2,1 km). Prazo da empresa: venceu 13h30.",
    );
  });

  it("resumo da sugestão (ninguém saiu)", () => {
    const item = caseItem({
      reason: "RESERVE_APPROVAL",
      reserveApproval: approval({
        trigger: "SUGGESTION",
        subjectFirstName: null,
        subjectLeftAt: null,
      }),
    });
    expect(reserveApprovalSummary(item, now)).toBe(
      "Sugestão de suplente sem resposta. Sugerido: Bruno Alves (★4,8 · 2,1 km). Prazo da empresa: venceu 13h30.",
    );
  });

  it("sem nota nem distância, o parêntese some; sem nome, 'o suplente'", () => {
    const item = caseItem({
      reason: "RESERVE_APPROVAL",
      reserveApproval: approval({
        suggested: { name: null, averageRating: null, distanceInKm: null },
      }),
    });
    expect(reserveApprovalSummary(item, now)).toBe(
      "Ana saiu às 13h10. Sugerido: o suplente. Prazo da empresa: venceu 13h30.",
    );
  });

  it("convite não aceito: 'não aceitou o convite', sem hora de saída", () => {
    const item = caseItem({
      reason: "RESERVE_APPROVAL",
      reserveApproval: approval({ trigger: "OFFER_MISSED", subjectFirstName: "Davi" }),
    });
    expect(reserveApprovalSummary(item, now)).toMatch(/^Davi não aceitou o convite\. Sugerido/);
  });

  it("prazo ainda não venceu: 'vence'", () => {
    const item = caseItem({
      reason: "RESERVE_APPROVAL",
      reserveApproval: approval({ expiredAt: null }),
    });
    expect(
      reserveApprovalSummary(item, brt("2026-11-24T13:20:00")),
    ).toContain("Prazo da empresa: vence 13h30.");
  });

  it("caso fechado pelo suporte e pela resposta da empresa", () => {
    expect(
      reserveApprovalSummary(
        caseItem({
          reason: "RESERVE_APPROVAL",
          status: "SAVED",
          closeReason: "SUPPORT_FOUND",
          closeNote:
            "Aprovado pelo suporte em nome de Carla Mendes (ligação às 14h35): ok",
          closedBy: { kind: "ADMIN", adminId: "a1", name: "Júlia Prado" },
        }),
        now,
      ),
    ).toBe("Aprovado pelo suporte (Júlia) em nome de Carla Mendes");
    expect(
      reserveApprovalSummary(
        caseItem({
          reason: "RESERVE_APPROVAL",
          status: "SAVED",
          closeReason: "SYSTEM_RESOLVED",
          closeNote: "A empresa respondeu: Carla aprovou Bruno às 13h33.",
          closedBy: { kind: "SYSTEM", adminId: null, name: null },
        }),
        now,
      ),
    ).toBe("A empresa respondeu");
  });

  it("gêmeo 'campo ausente': outros motivos e caso sem o resumo não ganham texto", () => {
    expect(reserveApprovalSummary(caseItem(), now)).toBeNull();
    expect(
      reserveApprovalSummary(caseItem({ reason: "RESERVE_APPROVAL" }), now),
    ).toBeNull();
    expect(
      reserveApprovalSummary(
        caseItem({ reason: "RESERVE_APPROVAL", reserveApproval: null }),
        now,
      ),
    ).toBeNull();
  });
});

describe("contestação de presença (lote da reunião de 30/11, R5/R6)", () => {
  it("motivo e ação sugerida", () => {
    expect(reasonLabel(supportCaseItem({ reason: "ATTENDANCE_DISPUTE" }), "16h30")).toBe(
      "Contestação de presença",
    );
    expect(actionLabel("ATTENDANCE_DISPUTE")).toBe(
      "Ligar para o freelancer e para a empresa; decidir em Verificação de serviços",
    );
  });

  it("motivo desconhecido (API mais nova) mostra o código, nunca um selo vazio", () => {
    const item = supportCaseItem({ reason: "OUTRO_MOTIVO" as never });
    expect(reasonLabel(item, "16h30")).toBe("OUTRO_MOTIVO");
    expect(actionLabel("OUTRO_MOTIVO" as never)).toBe("Abrir a vaga e decidir o que fazer");
  });

  it("selo de escalado só com o campo e com o caso aberto", () => {
    const at = brt("2026-11-07T09:05:00").toISOString();
    expect(escalatedLabel(supportCaseItem({ escalatedAt: at }))).toBe(
      "Escalado às 9h05: o prazo do freelancer para responder venceu",
    );
    expect(escalatedLabel(supportCaseItem({ escalatedAt: null }))).toBeNull();
    expect(escalatedLabel(supportCaseItem({}))).toBeNull();
    expect(escalatedLabel(supportCaseItem({ escalatedAt: at, status: "SAVED" }))).toBeNull();
  });

  it("link da Verificação de serviços, com o serviço quando a API manda", () => {
    expect(attendanceReviewHref({ jobId: "job-1" })).toBe("/verificacao-servicos?job=job-1");
    expect(attendanceReviewHref({ jobId: null })).toBe("/verificacao-servicos");
    expect(attendanceReviewHref({})).toBe("/verificacao-servicos");
  });

  it("contestação aberta × fechada", () => {
    expect(isOpenAttendanceDispute(supportCaseItem({ reason: "ATTENDANCE_DISPUTE" }))).toBe(true);
    expect(
      isOpenAttendanceDispute(supportCaseItem({ reason: "ATTENDANCE_DISPUTE", status: "IN_PROGRESS" })),
    ).toBe(true);
    expect(
      isOpenAttendanceDispute(supportCaseItem({ reason: "ATTENDANCE_DISPUTE", status: "SAVED" })),
    ).toBe(false);
    expect(isOpenAttendanceDispute(supportCaseItem({ reason: "NO_SHOW" }))).toBe(false);
  });
});
