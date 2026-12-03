import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import type { MonthlyGoalRequestItem } from "../infrastructure/monthly-goal-api";
import {
  approveAvailability,
  approveOutcomeMessage,
  blockRangeLabel,
  concentrationSignal,
  currentCompetenceMonth,
  formatCompetenceMonth,
  monthlyGoalErrorMessage,
  notEarnedText,
  recentCompetenceMonths,
  refuseAvailability,
  refuseReasonError,
  statusDetail,
} from "./monthly-goal-presentation";

const item = (over: Partial<MonthlyGoalRequestItem> = {}): MonthlyGoalRequestItem => ({
  id: "req-1",
  competenceMonth: "2026-12",
  blockNumber: 2,
  blockSize: 10,
  amountInCents: 10000,
  status: "PENDING",
  attempts: 0,
  countedServicesAtCreation: 21,
  createdAt: "2026-12-20T15:20:00.000Z",
  approvedAt: null,
  approvedBy: null,
  paidAt: null,
  paymentProof: null,
  failedAt: null,
  failureReason: null,
  creditUnknownAt: null,
  refusedAt: null,
  refusedBy: null,
  refuseReason: null,
  pixKeyMasked: "***@teste.dev",
  freelancer: { userId: "u-1", name: "Freelancer Teste", phone: null, email: null },
  current: { countedServices: 21, stillEarned: true, distinctCompanies: 4, topCompanyServices: 8 },
  ...over,
});

function apiError(status: number, body: Record<string, unknown>) {
  return new AxiosError("falhou", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: body,
  });
}

describe("mês do serviço (Brasília)", () => {
  it("23h30 do dia 31 em Brasília ainda é dezembro; 00h10 do dia 1º já é janeiro", () => {
    expect(currentCompetenceMonth(new Date("2027-01-01T02:30:00Z"))).toBe("2026-12");
    expect(currentCompetenceMonth(new Date("2027-01-01T03:10:00Z"))).toBe("2027-01");
  });

  it("opções do filtro: os últimos meses, virando o ano", () => {
    expect(recentCompetenceMonths(new Date("2027-01-10T12:00:00Z"), 3)).toEqual(["2027-01", "2026-12", "2026-11"]);
  });

  it("nome do mês por extenso", () => {
    expect(formatCompetenceMonth("2026-12")).toBe("dezembro de 2026");
    expect(formatCompetenceMonth("2026-13")).toBe("2026-13");
  });

  it("o bloco diz quantos serviços representa", () => {
    expect(blockRangeLabel({ blockNumber: 2, blockSize: 10 })).toBe("20 serviços bem avaliados (bloco 2)");
  });
});

describe("aprovar e recusar", () => {
  it("aprovar: só na fila, com a chave ligada e com o bloco ainda garantido", () => {
    expect(approveAvailability(item(), true)).toEqual({ allowed: true, reason: null });
    expect(approveAvailability(item({ status: "FAILED" }), true).allowed).toBe(true);
    expect(approveAvailability(item(), false)).toMatchObject({ allowed: false });
    expect(approveAvailability(item({ status: "PAID" }), true)).toMatchObject({ allowed: false, reason: "Pedido pago." });
    const fell = item({ current: { countedServices: 17, stillEarned: false, distinctCompanies: 3, topCompanyServices: 6 } });
    expect(approveAvailability(fell, true)).toMatchObject({ allowed: false, reason: notEarnedText(fell) });
  });

  it("o aviso de 'não está mais garantido' traz a conta e diz para não recusar", () => {
    const text = notEarnedText(item({ current: { countedServices: 17, stillEarned: false, distinctCompanies: 3, topCompanyServices: 6 } }));
    expect(text).toContain("hoje contam 17 de 20 serviços (faltam 3");
    expect(text).toContain("não recuse por isso");
  });

  it("recusar vale com a chave desligada, mas só na fila", () => {
    expect(refuseAvailability(item()).allowed).toBe(true);
    expect(refuseAvailability(item({ status: "APPROVED" })).allowed).toBe(false);
    expect(refuseAvailability(item({ status: "REFUSED" })).allowed).toBe(false);
  });

  it("motivo da recusa: 5 a 500 letras sem contar espaços nas pontas", () => {
    expect(refuseReasonError("  abc  ")).toMatch(/pelo menos 5/);
    expect(refuseReasonError("serviço combinado")).toBeNull();
    expect(refuseReasonError("x".repeat(501))).toMatch(/até 500/);
  });
});

describe("sinal de concentração", () => {
  it("70 % ou mais na mesma empresa é alerta, sempre com a conta", () => {
    const high = concentrationSignal(item({ current: { countedServices: 10, stillEarned: true, distinctCompanies: 2, topCompanyServices: 7 } }));
    expect(high).toEqual({ level: "alta", text: "7 de 10 serviços na mesma empresa (70 %), 2 empresas no mês." });
    expect(concentrationSignal(item()).level).toBe("normal");
    expect(
      concentrationSignal(item({ current: { countedServices: 0, stillEarned: false, distinctCompanies: 0, topCompanyServices: 0 } })).level,
    ).toBe("sem-dados");
  });
});

describe("textos de situação e de resultado", () => {
  const fmt = (iso: string) => `[${iso.slice(0, 10)}]`;

  it("crédito incerto pede para conferir na Woovi", () => {
    expect(
      statusDetail(item({ status: "APPROVED", creditUnknownAt: "2026-12-21T10:00:00.000Z" }), fmt),
    ).toContain("Confira na Woovi");
  });

  it("recusado mostra quem, quando e o motivo", () => {
    expect(
      statusDetail(
        item({
          status: "REFUSED",
          refusedAt: "2026-12-21T10:00:00.000Z",
          refusedBy: { id: "a-1", name: "Admin Teste" },
          refuseReason: "combinação com a empresa",
        }),
        fmt,
      ),
    ).toBe("Recusado por Admin Teste em [2026-12-21]: combinação com a empresa.");
  });

  it("resultado do aprovar", () => {
    expect(approveOutcomeMessage("PAID", 10000)).toMatchObject({ tone: "success" });
    expect(approveOutcomeMessage("PAID", 10000).text).toMatch(/Bônus de R\$\s100,00 pago\./);
    expect(approveOutcomeMessage("FAILED", 10000).tone).toBe("error");
    expect(approveOutcomeMessage("CREDIT_UNKNOWN", 10000).tone).toBe("warning");
  });

  it("erros pelo code da API (corpo plano ou embrulhado)", () => {
    expect(
      monthlyGoalErrorMessage(
        apiError(422, { code: "MONTHLY_GOAL_BLOCK_NOT_EARNED", message: "x", countedServices: 17, neededServices: 20 }),
      ),
    ).toBe("O bloco não está mais garantido. Hoje contam 17 de 20 serviços. O pedido continua na fila.");
    expect(monthlyGoalErrorMessage(apiError(403, { error: { code: "MONTHLY_GOAL_DISABLED", message: "x" } }))).toBe(
      "A Meta do mês está desligada na API.",
    );
    expect(monthlyGoalErrorMessage(apiError(404, {}))).toBe("A API ainda não tem a Meta do mês.");
  });
});
