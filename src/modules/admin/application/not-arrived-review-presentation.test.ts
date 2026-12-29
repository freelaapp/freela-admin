import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import {
  alreadyConfirmedText,
  NO_SHOW_SCORE_LOSS,
  notArrivedCallTarget,
  notArrivedDecisionCopy,
  notArrivedDecisionError,
  notArrivedDecisionResultText,
  notArrivedDueLabel,
  notArrivedFacts,
  notArrivedNote,
  notArrivedOutcomeText,
} from "./not-arrived-review-presentation";
import { brt, notArrivedReview } from "./support-queue.test-fixtures";
import type { VacancyOperations } from "../infrastructure/vacancy-ops-api";

/** Lote de 01/12, item 4: os textos do "Não chegou · conferir a falta" na Fila do suporte. */

const NOW = brt("2026-11-07T19:00:00");

function apiError(status: number, body: Record<string, unknown>) {
  return new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: body },
  });
}

function operations(over: Partial<VacancyOperations> = {}): VacancyOperations {
  return {
    vacancyId: "vac-na",
    jobId: "job-1",
    presence: null,
    arrivalCheck: {
      askedAt: brt("2026-11-07T18:15:00").toISOString(),
      answer: "NOT_ARRIVED",
      answeredAt: brt("2026-11-07T18:20:00").toISOString(),
      outcome: "CALLED",
      autoStartedAt: null,
      autoStartUndoneAt: null,
    },
    attendance: null,
    openSupportCases: [],
    openContestation: false,
    payout: null,
    feedback: null,
    pendingCandidacyCount: 0,
    providerConfirmedAt: null,
    shift: {
      startTime: brt("2026-11-07T18:00:00").toISOString(),
      endTime: brt("2026-11-07T23:00:00").toISOString(),
      relation: "DURING",
    },
    principal: {
      candidacyId: "cand-1",
      providerId: "p-1",
      userId: "u-1",
      name: "Ana Souza",
      phone: null,
      confirmedAt: null,
      prestart: null,
    },
    contractor: { name: "Bar do Zé", contactPhone: null },
    arrivalSignal: {
      text: "Sem leitura às 18h05: permissão de localização negada (app)",
      status: "NO_PERMISSION",
    },
    start: null,
    attendanceDetail: null,
    reserves: [],
    ...over,
  };
}

const texts = (f: { text: string }[]) => f.map((x) => x.text);

describe("o que o suporte precisa para decidir", () => {
  it("sem o detalhe da vaga: quem, quando e por onde, o serviço; nada de suplente nem sinal", () => {
    const facts = texts(notArrivedFacts(notArrivedReview(), null, NOW));
    expect(facts).toEqual([
      "Freelancer: Ana Souza (ainda é a pessoa escolhida na vaga).",
      "A empresa disse “Não chegou” hoje às 18h20 pelo WhatsApp.",
      "Serviço: ninguém tocou “Iniciar”.",
    ]);
  });

  it("com o detalhe da vaga: se o suplente foi chamado e o sinal de chegada do app da mesma pessoa", () => {
    const facts = texts(notArrivedFacts(notArrivedReview(), operations(), NOW));
    expect(facts).toContain("Suplente: foi chamado logo depois do “Não chegou”.");
    expect(facts).toContain(
      "Sinal de chegada do app de Ana: Sem leitura às 18h05: permissão de localização negada (app)",
    );
  });

  it("sem suplente, suplente ainda por decidir e sinal nenhum", () => {
    const sem = notArrivedFacts(
      notArrivedReview(),
      operations({
        arrivalCheck: { ...operations().arrivalCheck!, outcome: "NO_RESERVE" },
        arrivalSignal: null,
      }),
      NOW,
    );
    expect(texts(sem)).toContain("Suplente: não havia suplente para chamar.");
    expect(texts(sem)).toContain("Sinal de chegada do app de Ana: nenhum.");
    const pendente = notArrivedFacts(
      notArrivedReview(),
      operations({ arrivalCheck: { ...operations().arrivalCheck!, outcome: null } }),
      NOW,
    );
    expect(texts(pendente)).toContain("Suplente: o sistema ainda vai decidir se chama (no próximo minuto).");
  });

  it("o suplente entrou: diz de quem é a falta e não mostra o sinal (é do titular de agora)", () => {
    const review = notArrivedReview({
      freelancer: { candidacyId: "cand-1", name: "Ana Souza", phone: null, stillChosen: false },
      job: { status: "IN_PROGRESS", startedAt: brt("2026-11-07T18:50:00").toISOString() },
    });
    const ops = operations({
      principal: { ...operations().principal!, candidacyId: "cand-2", name: "Bruno" },
      arrivalSignal: { text: "Chegou às 18h45, a 30 m (app)", status: "INSIDE" },
    });
    const facts = texts(notArrivedFacts(review, ops, NOW));
    expect(facts[0]).toBe(
      "Freelancer: Ana Souza. Não é mais a pessoa escolhida: o suplente entrou ou a empresa trocou. A falta, se confirmada, é de Ana.",
    );
    expect(facts.some((t) => t.startsWith("Sinal de chegada"))).toBe(false);
    expect(facts).toContain("Serviço iniciado hoje às 18h50 (por quem está na vaga agora).");
  });

  it("depois do início pela localização: o “Não está aqui” e o início desfeito, sem dizer quem desfez", () => {
    const facts = texts(
      notArrivedFacts(notArrivedReview({ afterAutoStart: true, reportedVia: "SITE" }), null, NOW),
    );
    expect(facts[1]).toBe(
      "“Não está aqui” hoje às 18h20: o serviço tinha começado sozinho pela localização do celular de Ana, e o início foi desfeito (pela empresa ou pelo suporte).",
    );
  });

  it("a falta que já existe: deste aviso, ou de outra origem (sem somar outra)", () => {
    const deste = notArrivedFacts(
      notArrivedReview({
        infraction: {
          id: "fi-1",
          type: "NO_SHOW",
          status: "PENDING",
          createdBy: "contractor_not_arrived",
          pointsLost: 5,
          fromThisReport: true,
        },
      }),
      null,
      NOW,
    );
    expect(texts(deste)).toContain(
      "Falta deste “Não chegou” já registrada, que tirou 5 do score de reputação (em vigor).",
    );
    const outra = notArrivedFacts(
      notArrivedReview({
        infraction: {
          id: "fi-2",
          type: "NO_SHOW",
          status: "CONTESTED",
          createdBy: "attendance_v2",
          pointsLost: 5,
          fromThisReport: false,
        },
      }),
      null,
      NOW,
    );
    expect(texts(outra)).toContain(
      "Ana já tem uma falta deste serviço (origem: a resposta do fim do turno), que tirou 5 do score de reputação (contestada pelo freelancer). A “Falta confirmada” não soma outra.",
    );
  });

  it("dia por extenso quando o aviso é de outro dia", () => {
    const facts = notArrivedFacts(notArrivedReview(), null, brt("2026-11-09T10:00:00"));
    expect(texts(facts)[1]).toBe("A empresa disse “Não chegou” sáb 07/11 às 18h20 pelo WhatsApp.");
  });
});

describe("prazo de 24 h", () => {
  it("antes de subir: até quando, o prazo em horas e de onde vem", () => {
    expect(notArrivedDueLabel(notArrivedReview(), NOW)).toBe(
      "Sobe na fila amanhã às 18h20 se ninguém decidir: 24 h depois do “Não chegou” (prazo em Configurações). A falta nunca é registrada sozinha.",
    );
  });

  it("prazo vencido e a API ainda não marcou a subida (confere a cada minuto): 'em instantes', nunca a hora passada", () => {
    const vencido =
      "Sobe na fila em instantes se ninguém decidir: o prazo de 24 h depois do “Não chegou” já passou (prazo em Configurações; o sistema confere a cada minuto). A falta nunca é registrada sozinha.";
    // no minuto exato do prazo
    expect(notArrivedDueLabel(notArrivedReview(), brt("2026-11-08T18:20:00"))).toBe(vencido);
    // 10 min depois, ainda sem `escalatedAt`
    expect(notArrivedDueLabel(notArrivedReview(), brt("2026-11-08T18:30:00"))).toBe(vencido);
    // 1 min antes: a hora do prazo, como antes
    expect(notArrivedDueLabel(notArrivedReview(), brt("2026-11-08T18:19:00"))).toBe(
      "Sobe na fila hoje às 18h20 se ninguém decidir: 24 h depois do “Não chegou” (prazo em Configurações). A falta nunca é registrada sozinha.",
    );
  });

  it("já subiu, decidido ou sem prazo: nada (o selo vermelho cuida do escalado)", () => {
    expect(
      notArrivedDueLabel(notArrivedReview({ escalatedAt: NOW.toISOString(), escalationDueAt: null }), NOW),
    ).toBeNull();
    expect(notArrivedDueLabel(notArrivedReview({ state: "CONFIRMED", canDecide: false }), NOW)).toBeNull();
    expect(notArrivedDueLabel(notArrivedReview({ escalationDueAt: null }), NOW)).toBeNull();
  });
});

describe("como terminou", () => {
  const decided = {
    canDecide: false,
    closedBy: "SUPPORT" as const,
    decidedAt: brt("2026-11-07T18:55:00").toISOString(),
    decidedBy: { adminId: "adm-2", name: "Júlia Lima" },
    note: "Liguei para os dois: ela não foi.",
    escalationDueAt: null,
  };

  it("a conferir: nada", () => {
    expect(notArrivedOutcomeText(notArrivedReview(), NOW)).toBeNull();
  });

  it("fechado sozinho: o motivo (a pessoa iniciou, a empresa manteve, a empresa respondeu que compareceu)", () => {
    const at = { state: "DISMISSED" as const, canDecide: false, decidedAt: brt("2026-11-07T18:40:00").toISOString() };
    expect(notArrivedOutcomeText(notArrivedReview({ ...at, closedBy: "STARTED" }), NOW)).toBe(
      "Não foi falta: a pessoa iniciou o serviço depois do aviso da empresa. Fechado sozinho hoje às 18h40.",
    );
    expect(notArrivedOutcomeText(notArrivedReview({ ...at, closedBy: "KEPT" }), NOW)).toBe(
      "Não foi falta: a empresa manteve a pessoa na vaga. Fechado sozinho hoje às 18h40.",
    );
    expect(notArrivedOutcomeText(notArrivedReview({ ...at, closedBy: "ATTENDED_AT_END" }), NOW)).toBe(
      "Não foi falta: a empresa respondeu que a pessoa compareceu. Fechado sozinho hoje às 18h40.",
    );
  });

  it("decidido pelo suporte: quem, quando, o que foi registrado e a nota", () => {
    expect(
      notArrivedOutcomeText(
        notArrivedReview({
          ...decided,
          state: "CONFIRMED",
          noShowAppliedAt: brt("2026-11-07T18:55:01").toISOString(),
          infraction: {
            id: "fi-1",
            type: "NO_SHOW",
            status: "PENDING",
            createdBy: "contractor_not_arrived",
            pointsLost: 5,
            fromThisReport: true,
          },
        }),
        NOW,
      ),
    ).toBe(
      "Falta confirmada por Júlia Lima hoje às 18h55. A falta de Ana tirou 5 do score de reputação (em vigor). Nota: Liguei para os dois: ela não foi.",
    );
    // Anulada depois (contestação aceita): nunca "tirou".
    expect(
      notArrivedOutcomeText(
        notArrivedReview({
          ...decided,
          state: "CONFIRMED",
          noShowAppliedAt: brt("2026-11-07T18:55:01").toISOString(),
          infraction: {
            id: "fi-1",
            type: "NO_SHOW",
            status: "ANNULLED",
            createdBy: "contractor_not_arrived",
            pointsLost: 5,
            fromThisReport: true,
          },
        }),
        NOW,
      ),
    ).toBe(
      "Falta confirmada por Júlia Lima hoje às 18h55. A falta de Ana foi anulada depois, e o score de reputação voltou. Nota: Liguei para os dois: ela não foi.",
    );
    expect(notArrivedOutcomeText(notArrivedReview({ ...decided, state: "CONFIRMED" }), NOW)).toContain(
      "O registro da falta ainda está saindo (o sistema refaz sozinho em até 3 min).",
    );
    expect(
      notArrivedOutcomeText(
        notArrivedReview({ ...decided, state: "CONFIRMED", noShowAppliedAt: NOW.toISOString() }),
        NOW,
      ),
    ).toContain("Nada foi registrado: o cadastro de Ana não tem o identificador usado nas faltas.");
    expect(notArrivedOutcomeText(notArrivedReview({ ...decided, state: "DISMISSED" }), NOW)).toBe(
      "Não foi falta, decidido por Júlia Lima hoje às 18h55. Nada foi registrado contra Ana. Nota: Liguei para os dois: ela não foi.",
    );
  });
});

describe("a confirmação antes de enviar", () => {
  it("Falta confirmada: tira 5 do score uma vez só, de onde vem o 5, e o que mais acontece", () => {
    const copy = notArrivedDecisionCopy("NO_SHOW_CONFIRMED", notArrivedReview());
    expect(NO_SHOW_SCORE_LOSS).toBe(5);
    expect(copy.title).toBe("Confirmar a falta de Ana?");
    expect(copy.confirmLabel).toBe("Confirmar a falta");
    expect(copy.consequences[0]).toBe(
      "Registra a falta sem aviso de Ana neste serviço: tira 5 do score de reputação, uma vez só (o valor de hoje para a falta sem aviso; clicar de novo não tira outra vez).",
    );
    expect(copy.consequences).toContain("A suspensão, se houver, aparece em Ocorrências.");
  });

  it("Falta confirmada com o suplente na vaga e com falta de outra origem", () => {
    const copy = notArrivedDecisionCopy(
      "NO_SHOW_CONFIRMED",
      notArrivedReview({
        freelancer: { candidacyId: "cand-1", name: "Ana Souza", phone: null, stillChosen: false },
        infraction: {
          id: "fi-2",
          type: "NO_SHOW",
          status: "PENDING",
          createdBy: "attendance_v2",
          pointsLost: 5,
          fromThisReport: false,
        },
      }),
    );
    expect(copy.consequences).toContain(
      "Nada a mais: Ana já tem uma falta deste serviço (origem: a resposta do fim do turno).",
    );
    expect(copy.consequences).toContain(
      "A falta é de Ana, a pessoa perguntada, mesmo com outra pessoa na vaga agora.",
    );
  });

  it("Não foi falta: nada é registrado", () => {
    const copy = notArrivedDecisionCopy("NOT_A_NO_SHOW", notArrivedReview());
    expect(copy.title).toBe("Registrar “Não foi falta” para Ana?");
    expect(copy.confirmLabel).toBe("Confirmar: não foi falta");
    expect(copy.consequences[0]).toBe("Nada é registrado contra Ana e o score de reputação não muda.");
  });

  it("a nota vai sem espaços nas pontas e vale de 10 a 500 caracteres", () => {
    expect(notArrivedNote("   curta   ")).toEqual({ note: "curta", valid: false });
    expect(notArrivedNote("  Liguei para os dois.  ")).toEqual({ note: "Liguei para os dois.", valid: true });
    expect(notArrivedNote("x".repeat(501)).valid).toBe(false);
    expect(notArrivedNote("x".repeat(500)).valid).toBe(true);
  });
});

describe("o resultado da decisão (nunca diz que a falta saiu quando não saiu)", () => {
  const withLoss = notArrivedReview({
    state: "CONFIRMED",
    infraction: {
      id: "fi-1",
      type: "NO_SHOW",
      status: "PENDING",
      createdBy: "contractor_not_arrived",
      pointsLost: 5,
      fromThisReport: true,
    },
  });
  it("cada resultado da falta confirmada", () => {
    expect(
      notArrivedDecisionResultText({ outcome: "DECIDED", review: "CONFIRMED", infraction: "CREATED" }, withLoss),
    ).toEqual({ text: "Falta confirmada. A falta tirou 5 do score de reputação de Ana, uma vez só.", kind: "success" });
    expect(
      notArrivedDecisionResultText({ outcome: "ALREADY_DECIDED", review: "CONFIRMED", infraction: "LINKED" }, withLoss).text,
    ).toBe("Já estava decidido: falta confirmada. A falta deste “Não chegou” já estava registrada: nada a mais.");
    expect(
      notArrivedDecisionResultText({ outcome: "DECIDED", review: "CONFIRMED", infraction: "OTHER_ORIGIN" }, notArrivedReview()),
    ).toEqual({
      text: "Falta confirmada. Nada a mais: Ana já tinha uma falta deste serviço por outro motivo.",
      kind: "info",
    });
    expect(
      notArrivedDecisionResultText({ outcome: "DECIDED", review: "CONFIRMED", infraction: "NO_PROVIDER" }, notArrivedReview()).text,
    ).toBe(
      "Falta confirmada. Mas nada foi registrado: o cadastro de Ana não tem o identificador usado nas faltas. Avise o time técnico.",
    );
    expect(
      notArrivedDecisionResultText({ outcome: "DECIDED", review: "CONFIRMED", infraction: null }, notArrivedReview()),
    ).toEqual({ text: "Falta confirmada. O registro da falta sai em até 3 min (o sistema refaz sozinho).", kind: "info" });
    expect(
      notArrivedDecisionResultText({ outcome: "ALREADY_DECIDED", review: "CONFIRMED", infraction: null }, withLoss).text,
    ).toBe("Já estava decidido: falta confirmada. Nada a mais.");
  });

  it("não foi falta, nova ou repetida", () => {
    expect(
      notArrivedDecisionResultText({ outcome: "DECIDED", review: "DISMISSED", infraction: null }, notArrivedReview()),
    ).toEqual({ text: "Registrado: não foi falta. Ana recebe o aviso “Não ficou falta”.", kind: "success" });
    expect(
      notArrivedDecisionResultText({ outcome: "ALREADY_DECIDED", review: "DISMISSED", infraction: null }, notArrivedReview()).text,
    ).toBe("Já estava registrado: não foi falta. Nada mudou.");
  });
});

describe("erros da API em português (nunca a mensagem crua)", () => {
  it("validação da nota (400 em inglês do DTO, ou o 422 da API)", () => {
    const e400 = notArrivedDecisionError(
      apiError(400, { code: "BAD_REQUEST", message: "note must be longer than or equal to 10 characters" }),
    );
    expect(e400).toEqual({ text: "Conte o que você conferiu: de 10 a 500 caracteres.", stop: false, field: "note" });
    expect(notArrivedDecisionError(apiError(422, { code: "NOT_ARRIVED_REVIEW_NOTE_REQUIRED" })).field).toBe("note");
  });

  it("o sistema já fechou: o motivo, pelo `source`", () => {
    const at = (source: string) =>
      notArrivedDecisionError(apiError(409, { code: "NOT_ARRIVED_REVIEW_CLOSED", message: "x", source }));
    expect(at("STARTED")).toEqual({
      text: "O sistema já fechou este caso: a pessoa iniciou o serviço depois do aviso. Não foi falta; nada a fazer.",
      stop: true,
      field: null,
    });
    expect(at("KEPT").text).toContain("a empresa manteve a pessoa na vaga");
    expect(at("ATTENDED_AT_END").text).toContain("a empresa respondeu que a pessoa compareceu");
    expect(at("OUTRO").text).toBe("O sistema já fechou este caso como “Não foi falta”. Nada a fazer.");
  });

  it("outra pessoa já decidiu, caso sumido, motivo errado, fila desligada, indisponível, sem permissão, rede", () => {
    expect(
      notArrivedDecisionError(apiError(409, { code: "NOT_ARRIVED_REVIEW_DECIDED", review: "CONFIRMED" })).text,
    ).toBe("Outra pessoa do suporte já decidiu este caso: “Falta confirmada”. A sua decisão não foi gravada.");
    expect(
      notArrivedDecisionError(apiError(409, { code: "NOT_ARRIVED_REVIEW_DECIDED", review: "DISMISSED" })).text,
    ).toContain("“Não foi falta”");
    expect(notArrivedDecisionError(apiError(409, { code: "NOT_ARRIVED_REVIEW_NOT_FOUND" })).stop).toBe(true);
    expect(notArrivedDecisionError(apiError(422, { code: "NOT_ARRIVED_REVIEW_WRONG_CASE" })).text).toBe(
      "Este caso não é de conferir um “Não chegou”. Nada foi registrado.",
    );
    expect(notArrivedDecisionError(apiError(404, { code: "SUPPORT_CASE_NOT_FOUND" })).text).toBe(
      "Este caso não existe mais. Nada foi registrado. Feche e toque em Atualizar.",
    );
    expect(notArrivedDecisionError(apiError(404, { code: "FEATURE_DISABLED" })).text).toBe(
      "A fila do suporte foi desligada agora. Nada foi registrado.",
    );
    expect(notArrivedDecisionError(apiError(503, { code: "NOT_ARRIVED_REVIEW_UNAVAILABLE" }))).toEqual({
      text: "A decisão da falta não está disponível agora. Nada foi registrado. Tente de novo em instantes.",
      stop: false,
      field: null,
    });
    expect(notArrivedDecisionError(apiError(403, { code: "FORBIDDEN", message: "Forbidden resource" })).text).toBe(
      "Você não tem permissão para decidir casos da Fila do suporte (permissão de Vagas).",
    );
    expect(notArrivedDecisionError(new Error("Network Error"))).toEqual({
      text: "Não foi possível registrar a decisão. A nota continua aqui. Tente de novo.",
      stop: false,
      field: null,
    });
  });
});

describe("Ligar para o freelancer", () => {
  it("com o telefone do bloco; sem bloco ou sem telefone, nada", () => {
    expect(notArrivedCallTarget({ notArrivedReview: notArrivedReview() })).toEqual({
      label: "Ligar para Ana",
      phone: "5511977776666",
    });
    expect(notArrivedCallTarget({ notArrivedReview: null })).toBeNull();
    expect(
      notArrivedCallTarget({
        notArrivedReview: notArrivedReview({
          freelancer: { candidacyId: "c", name: "Ana", phone: null, stillChosen: true },
        }),
      }),
    ).toBeNull();
  });
});

describe("caso fechado porque os dois lados disseram que não foi", () => {
  const tail = " não foi. Não há o que decidir. A falta aparece em Ocorrências.";

  it("com o nome: o primeiro nome", () => {
    expect(alreadyConfirmedText("closed", notArrivedReview())).toBe(
      `A empresa e o freelancer disseram que Ana${tail}`,
    );
  });

  it("sem o bloco ou sem o nome: “a pessoa”, sem repetir “o freelancer”", () => {
    const noName = (name: string | null) =>
      notArrivedReview({ freelancer: { candidacyId: "c", name, phone: null, stillChosen: true } });
    for (const review of [null, undefined, noName(null), noName("  ")]) {
      expect(alreadyConfirmedText("closed", review)).toBe(
        `A empresa e o freelancer disseram que a pessoa${tail}`,
      );
    }
  });
});
