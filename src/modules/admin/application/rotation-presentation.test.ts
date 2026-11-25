import { describe, expect, it } from "vitest";
import { AxiosError } from "axios";
import {
  addDays,
  brasiliaToday,
  employerSumsLine,
  formatDayMonth,
  formatDayWeek,
  freelancerLimitLine,
  mergeWindowItems,
  worstWindowOf,
  isRotationDisabled,
  pairCountsLine,
  pairStatusLabel,
  releaseEffectLine,
  releaseMaxDay,
  releaseTargetOf422,
  releaseTargetOfRow,
  rotationBadge,
  rotationLimitOf,
  rotationOutLine,
  shadowSummaryLine,
  shiftsLine,
  validateReleaseInput,
} from "./rotation-presentation";
import type { RotationView } from "../infrastructure/rotation-api";

const base: RotationView = {
  mode: "ENFORCE",
  level: "OK",
  decision: "ALLOW",
  window: null,
  short: { used: 0, withThis: 1, limit: 3, days: 7 },
  long: { used: 1, withThis: 2, limit: 15, days: 30 },
  employerGroup: null,
  release: null,
  released: false,
  availableFrom: null,
};

function http(status: number, data: unknown) {
  const err = new AxiosError("x");
  err.response = { status, data } as never;
  return err;
}

describe("datas do rodízio (dia civil, nunca Brasília)", () => {
  it("formata o dia sem voltar um dia", () => {
    expect(formatDayMonth("2026-12-09")).toBe("09/12");
    expect(formatDayWeek("2026-12-09")).toBe("qua 09/12");
    expect(formatDayMonth(null)).toBe("");
  });

  it("hoje é o dia de Brasília: 01h UTC ainda é o dia anterior", () => {
    expect(brasiliaToday(new Date("2026-12-10T01:30:00Z"))).toBe("2026-12-09");
    expect(brasiliaToday(new Date("2026-12-10T12:00:00Z"))).toBe("2026-12-10");
  });

  it("o teto do 'Vale até' é hoje + 30", () => {
    expect(addDays("2026-11-25", 30)).toBe("2026-12-25");
    expect(releaseMaxDay("2026-11-25")).toBe("2026-12-25");
  });
});

describe("rotationBadge", () => {
  it("sem rotation: nada (a linha fica como era)", () => {
    expect(rotationBadge(undefined)).toBeNull();
    expect(rotationBadge(null)).toBeNull();
  });

  it("SHADOW que barraria: selo cinza, não desliga, sem Liberar", () => {
    const b = rotationBadge({
      ...base,
      mode: "SHADOW",
      level: "BLOCKED",
      decision: "BLOCK",
      window: "LONG",
      long: { used: 15, withThis: 16, limit: 15, days: 30 },
    })!;
    expect(b.tone).toBe("shadow");
    expect(b.text).toBe(
      "Passaria do limite: com esta vaga, seriam 16 turnos em 30 dias (limite 15; só contando)",
    );
    expect(b.disabled).toBe(false);
    expect(b.canRelease).toBe(false);
  });

  it("SHADOW perto do limite não mostra nada", () => {
    expect(rotationBadge({ ...base, mode: "SHADOW", level: "WARN", decision: "WARN", window: "LONG" })).toBeNull();
  });

  it("ENFORCE perto: âmbar com a conta da API", () => {
    const b = rotationBadge({
      ...base,
      level: "WARN",
      decision: "WARN",
      window: "LONG",
      long: { used: 12, withThis: 13, limit: 15, days: 30 },
    })!;
    expect(b.tone).toBe("warn");
    expect(b.text).toBe("Perto do limite: com esta vaga, 13 de 15 em 30 dias");
    expect(b.disabled).toBe(false);
  });

  it("ENFORCE no limite: desliga a linha e oferece Liberar com motivo", () => {
    const b = rotationBadge({
      ...base,
      level: "BLOCKED",
      decision: "BLOCK",
      window: "SHORT",
      short: { used: 3, withThis: 4, limit: 3, days: 7 },
      availableFrom: "2026-12-09",
    })!;
    expect(b.tone).toBe("blocked");
    expect(b.text).toBe(
      "No limite com esta empresa para esta vaga: já tem 3 em 7 dias · pode voltar a partir de 09/12",
    );
    expect(b.disabled).toBe(true);
    expect(b.canRelease).toBe(true);
  });

  it("ENFORCE no limite sem data: variante sem 'pode voltar'", () => {
    const b = rotationBadge({ ...base, level: "BLOCKED", decision: "BLOCK", window: "LONG", availableFrom: null })!;
    expect(b.text).not.toContain("pode voltar");
  });

  it("ENFORCE com liberação USADA: linha habilitada, diz quem liberou", () => {
    const b = rotationBadge({
      ...base,
      level: "BLOCKED",
      decision: "ALLOW",
      released: true,
      window: "SHORT",
      release: { extraShifts: 1, validUntil: "2026-12-10", byName: "Ana Lima", reason: "Evento fechado" },
    })!;
    expect(b.tone).toBe("released");
    expect(b.disabled).toBe(false);
    expect(b.text).toBe('Liberado até 10/12. Liberada por Ana Lima: "Evento fechado"');
  });

  it("liberação que cobre o dia mas não foi usada (released:false) não vira selo", () => {
    expect(
      rotationBadge({ ...base, release: { extraShifts: 1, validUntil: "2026-12-10", byName: "A", reason: "x" } }),
    ).toBeNull();
  });
});

describe("textos do relatório", () => {
  const group = (kind: string) => ({
    key: "k",
    kind,
    label: "Rede Bar do Zé",
    cnpjRoot: "11.222.333",
    stores: [
      { contractorId: "1", name: "Bar do Zé Pinheiros" },
      { contractorId: "2", name: "Bar do Zé Moema" },
    ],
  });

  it("como a empresa soma", () => {
    expect(employerSumsLine(group("CNPJ_ROOT"))).toBe(
      "Conta junto: Bar do Zé Pinheiros, Bar do Zé Moema (mesmo CNPJ raiz 11.222.333)",
    );
    expect(employerSumsLine(group("NETWORK"))).toContain("(mesma rede no Freela)");
    expect(employerSumsLine(group("SINGLE"))).toContain("(só este cadastro: sem CNPJ)");
  });

  it("contagens e turnos usam os números da API", () => {
    expect(
      pairCountsLine({ long: { peak: 15, limit: 15, days: 30 }, short: { peak: 1, limit: 3, days: 7 } }),
    ).toBe("30 dias: 15 de 15 · 7 dias: 1 de 3");
    expect(
      shiftsLine([
        { vacancyId: "a", day: "2026-11-14", storeName: "x", state: "DONE" },
        { vacancyId: "b", day: "2026-11-28", storeName: "x", state: "UPCOMING" },
      ]),
    ).toBe("Turnos: 14/11 (feitos) · 28/11 (confirmados)");
  });

  it("situação do par, com e sem liberação", () => {
    expect(pairStatusLabel({ status: "LIMIT", release: null })).toBe("No limite");
    expect(pairStatusLabel({ status: "WARN", release: null })).toBe("Perto");
    expect(
      pairStatusLabel({ status: null, release: { id: "r", extraShifts: 1, validUntil: "2026-12-10", byName: null, reason: "x" } }),
    ).toBe("Liberado até 10/12");
  });

  it("o resumo do modo teste cita a fonte", () => {
    const line = shadowSummaryLine(
      "SHADOW",
      { events: 9, pairs: 5, vacancies: 6, byEntryPoint: { ROUND_ASK: 5, CANDIDATE_LIST: 3, RESERVE_RANK: 1 } },
      "2026-11-25T10:00:00.000Z",
    );
    expect(line).toBe(
      "Teriam ficado de fora: 9 escolhas em 6 vagas (pré-seleção 5 · lista 3 · suplente 1). Fonte: eventos do modo teste desde 25/11.",
    );
  });

  it("linha do freelancer só aparece com algo a dizer", () => {
    expect(freelancerLimitLine([])).toBeNull();
    expect(freelancerLimitLine([{ status: null }])).toBeNull();
    expect(freelancerLimitLine([{ status: "LIMIT" }, { status: "WARN" }])).toBe(
      "Limite de turnos: no limite com 1 empresa · perto com 1 empresa",
    );
  });

  it("rodada: 'Ficaram de fora'", () => {
    expect(
      rotationOutLine({ name: "Maria Souza", window: "LONG", used: 15, limit: 15, days: 30, availableFrom: "2026-12-12", release: null }),
    ).toBe("Maria Souza · no limite (15 de 15 em 30 dias) · volta a partir de 12/12");
  });
});

describe("liberar com motivo", () => {
  const today = "2026-11-25";
  it("valida turnos, data (hoje até hoje+30) e motivo (10 letras)", () => {
    expect(validateReleaseInput({ extraShifts: 1, validUntil: "2026-11-25", reason: "Evento fechado" }, today)).toEqual({});
    expect(validateReleaseInput({ extraShifts: 4, validUntil: "2026-11-25", reason: "Evento fechado" }, today).extraShifts).toBeTruthy();
    expect(validateReleaseInput({ extraShifts: 1, validUntil: "2026-11-24", reason: "Evento fechado" }, today).validUntil).toBe(
      "Escolha uma data até 25/12.",
    );
    expect(validateReleaseInput({ extraShifts: 1, validUntil: "2026-12-26", reason: "Evento fechado" }, today).validUntil).toBeTruthy();
    expect(validateReleaseInput({ extraShifts: 1, validUntil: "2026-11-30", reason: "curto" }, today).reason).toBe(
      "Conte o motivo em pelo menos 10 letras.",
    );
  });

  it("emoji conta como uma letra, como no banco", () => {
    expect(validateReleaseInput({ extraShifts: 1, validUntil: "2026-11-30", reason: "😀".repeat(5) }, today).reason).toBeTruthy();
    expect(validateReleaseInput({ extraShifts: 1, validUntil: "2026-11-30", reason: "😀".repeat(10) }, today).reason).toBeUndefined();
  });

  it("mostra o tamanho da exceção com os números da API", () => {
    const summary = {
      mode: "ENFORCE" as const,
      shadowSince: null,
      params: { shortLimit: 3, shortDays: 7, longLimit: 15, longDays: 30, warnPct: 75 },
      warnAt: null,
      sentence: null,
    };
    expect(releaseEffectLine(summary, 1, "2026-12-10")).toBe("Com 1 a mais: até 4 em 7 dias e 16 em 30 dias, até 10/12.");
    expect(releaseEffectLine(null, 1, "2026-12-10")).toBeNull();
  });
});

describe("erros da API", () => {
  it("404 FEATURE_DISABLED é 'desligado'", () => {
    expect(isRotationDisabled(http(404, { error: { code: "FEATURE_DISABLED", message: "x" } }))).toBe(true);
    expect(isRotationDisabled(http(404, { error: { code: "OTHER" } }))).toBe(false);
  });

  it("lê o 422 do Colocar na vaga com o details.release", () => {
    const err = http(422, {
      error: {
        code: "ROTATION_LIMIT_REACHED",
        message: "Maria está no limite",
        details: {
          window: "SHORT",
          used: 3,
          withThis: 4,
          limit: 3,
          days: 7,
          availableFrom: "2026-12-09",
          release: { providerGlobalId: "p", contractorId: "c", vacancyId: "v", suggestedValidUntil: "2026-11-29" },
        },
      },
    });
    const out = rotationLimitOf(err)!;
    expect(out.message).toBe("Maria está no limite");
    expect(out.details.release?.suggestedValidUntil).toBe("2026-11-29");
    expect(rotationLimitOf(http(422, { error: { code: "OUTRO" } }))).toBeNull();
    expect(rotationLimitOf(http(500, {}))).toBeNull();
  });
});

describe("alvo do diálogo de liberação", () => {
  const group = {
    key: "k",
    kind: "CNPJ_ROOT",
    label: "Bar do Zé",
    cnpjRoot: "11.222.333",
    stores: [
      { contractorId: "c1", name: "Pinheiros" },
      { contractorId: "c2", name: "Moema" },
    ],
  };

  it("da linha da lista: a pessoa, a loja do grupo e a situação de hoje", () => {
    const t = releaseTargetOfRow({
      providerName: "Maria Souza",
      providerGlobalId: "p1",
      rotation: {
        mode: "ENFORCE",
        level: "BLOCKED",
        decision: "BLOCK",
        window: "SHORT",
        short: { used: 3, withThis: 4, limit: 3, days: 7 },
        long: { used: 3, withThis: 4, limit: 15, days: 30 },
        employerGroup: group,
        release: null,
        availableFrom: null,
      },
    });
    expect(t).toMatchObject({
      providerGlobalId: "p1",
      contractorId: "c1",
      employerLabel: "Bar do Zé",
      storeNames: ["Pinheiros", "Moema"],
      todayLine: "Hoje: 3 de 3 em 7 dias (no limite)",
    });
  });

  it("sem id global ou sem grupo, não há alvo (o link some)", () => {
    expect(releaseTargetOfRow({ providerName: "x", providerGlobalId: null, rotation: undefined })).toBeNull();
  });

  it("do 422: usa a pessoa, a loja e o dia sugerido que a API mandou", () => {
    const out = releaseTargetOf422(
      {
        window: "SHORT",
        used: 3,
        withThis: 4,
        limit: 3,
        days: 7,
        availableFrom: "2026-12-09",
        release: { providerGlobalId: "p9", contractorId: "c9", vacancyId: "v1", suggestedValidUntil: "2026-11-29" },
      },
      "Maria Souza",
      group,
    )!;
    expect(out.target.providerGlobalId).toBe("p9");
    expect(out.target.contractorId).toBe("c9");
    expect(out.initialValidUntil).toBe("2026-11-29");
    expect(out.target.todayLine).toBe("Hoje: 3 de 3 em 7 dias (no limite)");
    expect(
      releaseTargetOf422({ window: "SHORT", used: 3, withThis: 4, limit: 3, days: 7, availableFrom: null, release: null }, "x"),
    ).toBeNull();
  });
});

describe("duas janelas na ficha do freelancer (I1)", () => {
  const g = (key: string) => ({ providerGlobalId: "p", employerGroup: { key } });
  it("junta por empresa, ficando com a pior situação", () => {
    const merged = mergeWindowItems(
      [{ ...g("a"), status: "WARN" }, { ...g("b"), status: null }],
      [{ ...g("a"), status: "LIMIT" }, { ...g("c"), status: "WARN" }],
    );
    expect(merged.map((i) => [i.employerGroup?.key, i.status]).sort()).toEqual([
      ["a", "LIMIT"],
      ["b", null],
      ["c", "WARN"],
    ]);
  });
  it("abre a janela com mais gente no limite; empate fica na longa", () => {
    expect(worstWindowOf([{ status: null }], [{ status: "LIMIT" }])).toBe("SHORT");
    expect(worstWindowOf([{ status: "LIMIT" }], [{ status: "LIMIT" }])).toBe("LONG");
    expect(worstWindowOf([{ status: "LIMIT" }], [{ status: "WARN" }])).toBe("LONG");
    expect(worstWindowOf([{ status: "WARN" }], [{ status: "WARN" }, { status: "WARN" }])).toBe("SHORT");
  });
});
