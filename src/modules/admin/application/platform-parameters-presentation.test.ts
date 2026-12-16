import { describe, expect, it } from "vitest";

import {
  NEW_STORE_FEE_WAIVER_KEY,
  capSeatsLabel,
  changeLine,
  changeScopeNote,
  formatParameterValue,
  lastChangeLabel,
  parameterAmount,
  parameterSubjectOf,
  parameterSubjectTitle,
  isFlagParameter,
  rangeSummary,
  parameterIsOn,
  parameterValueLabel,
  rangeHint,
  saveButtonLabel,
  savedMessage,
  stateLabel,
  validateParameterInput,
} from "./platform-parameters-presentation";
import type { PlatformParameter } from "../infrastructure/platform-parameters-api";

const param = (over: Partial<PlatformParameter> = {}): PlatformParameter => ({
  key: "ranking.worked_here_cap_pct",
  label: "Já trabalhou aqui: teto",
  help: "",
  unit: "%",
  value: 50,
  defaultValue: 50,
  min: 0,
  max: 100,
  isDefault: true,
  inEffect: true,
  version: 0,
  updatedAt: null,
  updatedBy: null,
  ...over,
});

describe("platform-parameters-presentation", () => {
  it("estado: em vigor ou guardado com a regra desligada", () => {
    expect(stateLabel(param({ inEffect: true }))).toBe("Em vigor");
    expect(stateLabel(param({ inEffect: false }))).toBe("Guardado; regra desligada");
  });

  it("valor com a unidade", () => {
    expect(formatParameterValue(50, "%")).toBe("50%");
    expect(formatParameterValue(2, "turnos")).toBe("2 turnos");
    expect(formatParameterValue(7, "")).toBe("7");
  });

  it("teto: com o tamanho da rodada, quantos cabem (arredonda para baixo); sem ele, só o teto", () => {
    expect(capSeatsLabel(50, 10)).toBe("5 da lista de 10");
    expect(capSeatsLabel(35, 10)).toBe("3 da lista de 10");
    expect(capSeatsLabel(100, 10)).toBe("10 da lista de 10");
    expect(capSeatsLabel(50, 6)).toBe("3 da lista de 6");
    expect(capSeatsLabel(0, 8)).toBe("0 da lista de 8");
    expect(capSeatsLabel(50)).toBe("teto 50%");
    expect(capSeatsLabel(50, 0)).toBe("teto 50%");
  });

  it("última mudança: autor e data, ou valor inicial", () => {
    expect(lastChangeLabel(param())).toBe("Valor inicial (ninguém alterou)");
    expect(
      lastChangeLabel(
        param({
          isDefault: false,
          updatedAt: "2026-11-23T17:05:00.000Z",
          updatedBy: "Ana Lima",
          version: 2,
        }),
      ),
    ).toBe("Alterado por Ana Lima em 23/11/2026, 14:05");
    expect(
      lastChangeLabel(param({ isDefault: false, version: 2, updatedAt: "2026-11-23T17:05:00.000Z" })),
    ).toBe("Alterado por um admin em 23/11/2026, 14:05");
    // voltou ao padrão (50) mas alguém já alterou: não é "valor inicial"
    expect(
      lastChangeLabel(param({ isDefault: true, version: 3, updatedAt: "2026-11-23T17:05:00.000Z", updatedBy: "Diego" })),
    ).toBe("Alterado por Diego em 23/11/2026, 14:05");
  });

  it("validação: faixa, igual ao de hoje, motivo de 5 a 500", () => {
    const p = param();
    expect(validateParameterInput(p, "", "Motivo bom")).toEqual({
      value: "Use um número entre 0 e 100.",
      reason: null,
    });
    expect(validateParameterInput(p, "101", "Motivo bom").value).toBe("Use um número entre 0 e 100.");
    expect(validateParameterInput(p, "3.5", "Motivo bom").value).toBe("Use um número entre 0 e 100.");
    expect(validateParameterInput(p, "50", "Motivo bom").value).toBe("É o valor de hoje.");
    expect(validateParameterInput(p, "30", "abc").reason).toBe("Conte o motivo em pelo menos 5 letras.");
    expect(validateParameterInput(p, "30", "   abcd  ").reason).toBe("Conte o motivo em pelo menos 5 letras.");
    expect(validateParameterInput(p, "30", "x".repeat(501)).reason).toBe("O motivo pode ter até 500 letras.");
    expect(validateParameterInput(p, "30", "Pedido do Diego")).toEqual({ value: null, reason: null });
  });

  it("linha do histórico: data, quem, de -> para, motivo", () => {
    expect(
      changeLine(
        {
          oldValue: 50,
          newValue: 30,
          defaultValue: 50,
          reason: "Pedido do Diego",
          admin: "Ana Lima",
          createdAt: "2026-11-23T17:05:00.000Z",
        },
        "%",
      ),
    ).toBe('23/11/2026, 14:05 · Ana Lima · 50% → 30% · "Pedido do Diego"');
    expect(
      changeLine(
        { oldValue: null, newValue: 30, defaultValue: 50, reason: "Primeiro ajuste", admin: null, createdAt: "2026-11-23T17:05:00.000Z" },
        "%",
      ),
    ).toBe('23/11/2026, 14:05 · um admin · 50% → 30% · "Primeiro ajuste"');
  });
});

describe("platform-parameters-presentation: dias sem taxa para empresa nova", () => {
  const newStore = (over: Partial<PlatformParameter> = {}) =>
    param({
      key: NEW_STORE_FEE_WAIVER_KEY,
      label: "Dias sem taxa para empresa nova",
      unit: "dias",
      value: 0,
      defaultValue: 0,
      min: 0,
      max: 31,
      ...over,
    });

  it("a chave é a da API", () => {
    expect(NEW_STORE_FEE_WAIVER_KEY).toBe("fee_waiver.new_store_days");
  });

  it("valor: o número com a unidade no cartão; nas frases, 0 vira Desligado; 1 dia no singular", () => {
    expect(parameterAmount(newStore(), 0)).toBe("0 dias");
    expect(parameterAmount(newStore(), 1)).toBe("1 dia");
    expect(parameterAmount(newStore(), 7)).toBe("7 dias");
    expect(parameterValueLabel(newStore(), 0)).toBe("Desligado");
    expect(parameterValueLabel(newStore(), 7)).toBe("7 dias");
    // Os outros parâmetros não mudam: 0% continua 0%.
    expect(parameterValueLabel(param(), 0)).toBe("0%");
    expect(parameterValueLabel(param({ key: "rotation.short_window_days", unit: "dias" }), 1)).toBe("1 dia");
  });

  it("estado: 0 = Desligado (cinza); acima de 0 com a taxa do plano ligada = Em vigor", () => {
    expect(stateLabel(newStore({ value: 0 }))).toBe("Desligado");
    expect(parameterIsOn(newStore({ value: 0 }))).toBe(false);
    expect(stateLabel(newStore({ value: 7 }))).toBe("Em vigor");
    expect(parameterIsOn(newStore({ value: 7 }))).toBe(true);
    expect(stateLabel(newStore({ value: 7, inEffect: false }))).toBe("Guardado; regra desligada");
    expect(parameterIsOn(newStore({ value: 7, inEffect: false }))).toBe(false);
    // Nos outros, 0 é um número como outro qualquer.
    expect(stateLabel(param({ value: 0 }))).toBe("Em vigor");
    expect(parameterIsOn(param({ value: 0 }))).toBe(true);
  });

  it("grupo, faixa e a partir de quando vale", () => {
    expect(parameterSubjectOf(NEW_STORE_FEE_WAIVER_KEY)).toBe("taxa");
    expect(parameterSubjectOf("ranking.worked_here_cap_pct")).toBe("selecao");
    expect(rangeHint(newStore())).toBe("Entre 0 e 31. 0 = desligado.");
    expect(rangeHint(param())).toBe("Entre 0 e 100.");
    expect(changeScopeNote(NEW_STORE_FEE_WAIVER_KEY, "Desligado")).toBe(
      "Vale para as empresas que se cadastrarem daqui em diante (leva até 1 minuto). Quem já se cadastrou " +
        "não muda: para dar a semana a uma loja que já existe, use Redes > Dar semana sem taxa.",
    );
    expect(changeScopeNote("ranking.worked_here_cap_pct", "50%")).toBe(
      "Vale para as próximas vagas abertas. As vagas já abertas continuam com 50%.",
    );
    expect(changeScopeNote("rotation.short_limit", "3 turnos")).toBe(
      "Vale para as próximas escolhas. Turnos já confirmados não mudam.",
    );
  });

  it("botão e aviso de salvar", () => {
    expect(saveButtonLabel(newStore(), 7)).toBe("Salvar 7 dias");
    expect(saveButtonLabel(newStore({ value: 7 }), 0)).toBe("Salvar e desligar");
    expect(saveButtonLabel(param(), 30)).toBe("Salvar 30%");
    expect(savedMessage(newStore(), 7)).toBe(
      "Dias sem taxa para empresa nova salvo: 7 dias. Vale para as próximas empresas que se cadastrarem.",
    );
    expect(savedMessage(newStore({ value: 7 }), 0)).toBe(
      "Dias sem taxa para empresa nova: desligado. As próximas empresas que se cadastrarem pagam a taxa normal.",
    );
    expect(savedMessage(param(), 30)).toBe("Já trabalhou aqui: teto salvo: 30%. Vale para as próximas vagas.");
    expect(savedMessage(param({ key: "rotation.short_limit", label: "Turnos", unit: "turnos" }), 4)).toBe(
      "Turnos salvo: 4 turnos. Vale para as próximas escolhas.",
    );
  });

  it("histórico: Desligado → 7 dias", () => {
    expect(
      changeLine(
        { oldValue: null, newValue: 7, defaultValue: 0, reason: "Pedido do Denner", admin: "Ana", createdAt: "2026-12-02T17:05:00.000Z" },
        "dias",
        NEW_STORE_FEE_WAIVER_KEY,
      ),
    ).toBe('02/12/2026, 14:05 · Ana · Desligado → 7 dias · "Pedido do Denner"');
  });
});

describe("Meta do mês nos parâmetros", () => {
  it("grupo próprio e troca que vale a partir do próximo mês", () => {
    expect(parameterSubjectOf("monthly_goal.block_size")).toBe("taxa");
    expect(parameterSubjectOf("monthly_goal.block_amount_reais")).toBe("taxa");
    expect(changeScopeNote("monthly_goal.block_amount_reais", "R$ 100")).toBe(
      "Vale a partir do próximo mês. O mês em andamento continua com R$ 100 (a regra de cada mês fica gravada).",
    );
  });
});

describe("assuntos da aba Regras", () => {
  it.each([
    ["ranking.worked_here_cap_pct", "selecao"],
    ["vip.preselection_max_inactive_months", "selecao"],
    ["reserve_approval.far_hours", "suplente"],
    ["penalty.min_notice_hours", "cancelamento"],
    ["cancellation.retain_insurance", "cancelamento"],
    ["penalty.suspension_from_no_show", "faltas"],
    ["arrival.not_arrived_review_hours", "faltas"],
    ["attendance.provider_answer_hours", "faltas"],
    ["contest.window_hours", "faltas"],
    ["rotation.warn_pct", "rodizio"],
    ["fee_waiver.new_store_days", "taxa"],
    ["monthly_goal.block_size", "taxa"],
    ["privacy.inactive_months", "privacidade"],
    ["records.retention_years", "privacidade"],
    ["client_report.efficiency_goal_pct", "relatorio"],
    ["qualquer.coisa_nova", "outras"],
  ] as const)("%s → %s", (key, subject) => {
    expect(parameterSubjectOf(key)).toBe(subject);
  });

  it("título do assunto", () => {
    expect(parameterSubjectTitle("taxa")).toBe("Taxa e bônus");
    expect(parameterSubjectTitle("outras")).toBe("Outras regras");
  });
});

describe("parâmetros de 0 ou 1", () => {
  const flag = { unit: "0 ou 1", min: 0, max: 1 };
  it("aparecem como Sim / Não", () => {
    expect(isFlagParameter(flag)).toBe(true);
    expect(isFlagParameter({ unit: "dias" })).toBe(false);
    expect(formatParameterValue(1, "0 ou 1")).toBe("Sim");
    expect(formatParameterValue(0, "0 ou 1")).toBe("Não");
    expect(parameterAmount(flag, 1)).toBe("Sim");
    expect(rangeSummary(flag)).toBe("Escolha: Sim ou Não");
    expect(rangeSummary({ unit: "%", min: 0, max: 100 })).toBe("Faixa: 0 a 100");
    expect(rangeHint({ key: "cancellation.retain_insurance", ...flag })).toBe("Escolha Sim ou Não.");
  });
});
