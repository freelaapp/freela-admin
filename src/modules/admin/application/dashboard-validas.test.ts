import { describe, expect, it } from "vitest";
import type { AdminDashboard } from "../infrastructure/dashboard-api";
import { buildPeriodGroups, buildVacancyOutcomeView } from "./dashboard-presentation";
import {
  DAY_PERIOD,
  MONTH_PERIOD,
  serviceDateBlock,
  serviceDateBlockWithValid,
} from "./__tests__/dashboard-service-date.fixture";

// Pedido do Denner (28/12/2026): as porcentagens dos cards de vagas são sobre as vagas VÁLIDAS
// (oficiais que já começaram, menos as canceladas), e não sobre todas. O número grande segue contando o
// grupo inteiro; a legenda diz quantas entram na conta quando for diferente.

const data = (svc = serviceDateBlockWithValid()): AdminDashboard => ({
  generatedAt: "2026-11-17T13:00:00.000Z",
  totals: {},
  indicators: {},
  vacanciesByServiceDate: svc,
});
const vagas = (svc?: ReturnType<typeof serviceDateBlockWithValid>) =>
  buildPeriodGroups(data(svc)).flatMap((g) => g.cards);
const card = (id: string, svc?: ReturnType<typeof serviceDateBlockWithValid>) =>
  vagas(svc).find((c) => c.id === id)!;

describe("cards de vagas: porcentagem sobre as válidas", () => {
  it("Concluídas: 6 de 10 válidas, com a conta e o período anterior pela mesma regra", () => {
    const c = card("SD-COMPLETED");
    expect(c.value).toBe("6");
    expect(c.caption).toBe("60,0% das válidas");
    expect(c.details.calc).toContain("6 ÷ 10 vagas válidas em novembro/2026 (mês inteiro) = 60,0%");
    expect(c.details.calc).toContain(
      "Válidas: 11 oficiais cujo serviço já começou − 1 cancelada = 10",
    );
    expect(c.details.calc).toContain("Em outubro/2026 (mês inteiro): 5 ÷ 8 válidas = 62,5%");
  });

  it("grupo com vaga que ainda não começou: o número conta todas e a legenda diz quantas entram", () => {
    const c = card("SD-NO_FREELANCER");
    expect(c.value).toBe("2");
    expect(c.caption).toBe("10,0% das válidas · 1 de 2 entra na conta");
    expect(c.details.calc).toContain(
      "1 vaga deste card ainda não começou e fica fora da porcentagem até a hora do serviço",
    );
  });

  it("falta: segue dizendo as cobertas por suplente", () => {
    expect(card("SD-NO_SHOW").caption).toBe(
      "10,0% das válidas · 2 faltas cobertas por suplente",
    );
  });

  it("Canceladas: fatia das oficiais, com o nome da base, e fora das válidas", () => {
    const c = card("SD-CANCELLED");
    expect(c.value).toBe("2");
    expect(c.caption).toBe("13,3% das oficiais · fora das válidas");
    expect(c.details.calc).toContain("2 ÷ 15 vagas oficiais do período = 13,3%");
    expect(c.details.calc).toContain("não tem porcentagem sobre elas");
  });

  it("Ainda vão acontecer: a % é só da que já passou da hora de início, que está nas válidas", () => {
    const c = card("SD-UPCOMING");
    expect(c.value).toBe("3");
    expect(c.caption).toBe("Fora das válidas até começar · 1 já passou da hora: 10,0% das válidas");
    expect(c.details.calc).toContain("paga sem check-in, aguardando pagamento ou aberta");
    expect(c.details.calc).toContain("1 ÷ 10 vagas válidas = 10,0%");
  });

  it("as porcentagens sobre as válidas que aparecem nos cards somam 100%", () => {
    const shares = vagas().flatMap((c) => c.caption?.match(/([\d,]+)% das válidas/)?.[1] ?? []);
    expect(shares.reduce((sum, share) => sum + Number(share.replace(",", ".")), 0)).toBeCloseTo(100);
  });

  it("o total traz as válidas, e as parcelas do ? somam as válidas", () => {
    const c = card("SD-TOTAL");
    expect(c.caption).toContain("10 válidas");
    expect(c.details.calc).toContain(
      "10 = 6 concluídas + 1 confirmou e não foi + 1 sem freelancer + 1 em andamento ou aguardando encerrar + 1 que já passou da hora de início e ainda não começou",
    );
    expect(c.details.calc).toContain("4 oficiais ainda não começaram");
  });

  it("nenhum card divide por 'total'", () => {
    for (const c of vagas()) expect(c.caption ?? "").not.toContain("do total");
  });

  it("nenhuma vaga começou ainda: sem porcentagem inventada", () => {
    const svc = serviceDateBlockWithValid(DAY_PERIOD);
    const none = { ...svc.valid!.current, official: 0, cancelled: 0, valid: 0 };
    const empty = {
      ...svc,
      valid: { ...svc.valid!, current: none },
      groups: svc.groups.map((g) => ({
        ...g,
        inValid: { current: 0, previous: g.inValid!.previous },
        shareOfValid: g.shareOfValid && {
          ...g.shareOfValid,
          current: { value: null, numerator: 0, denominator: 0 },
        },
      })),
    };
    expect(card("SD-COMPLETED", empty).caption).toBe("Sem vaga válida no período");
  });
});

describe("destino das vagas: a mesma base", () => {
  const view = buildVacancyOutcomeView(data())!;
  const group = (id: string) => view.officialGroups.find((g) => g.id === id)!;

  it("cada grupo diz a base; a linha usa as que já começaram", () => {
    expect(group("COMPLETED").base).toBe("% sobre as 10 vagas válidas");
    expect(group("COMPLETED").rows[0].share).toBe("60,0%");
    expect(group("NO_FREELANCER").base).toBe(
      "% sobre as 10 vagas válidas · 1 de 2 entra na conta",
    );
    const row = group("NO_FREELANCER").rows[0];
    expect(row).toMatchObject({ value: "2", share: "10,0%" });
    expect(row.help).toContain("1 ÷ 10 vagas válidas");
    expect(row.help).toContain("Em outubro/2026 (mês inteiro): 2 ÷ 8 válidas = 25,0%");
  });

  it("canceladas sobre as oficiais, com a base escrita; nas que vão acontecer, só a que já passou da hora", () => {
    expect(group("CANCELLED").base).toBe("% sobre as 15 vagas oficiais · fora das válidas");
    expect(group("CANCELLED").rows[0].share).toBe("13,3%");
    expect(group("UPCOMING").base).toBe(
      "Fora das válidas até começar · 1 já passou da hora: 10,0% das válidas",
    );
    expect(group("UPCOMING").rows[0].share).toBeUndefined();
    expect(group("UPCOMING").rows[0].help).toContain("1 ÷ 10 vagas válidas = 10,0%");
    expect(group("UPCOMING").rows[0].help).not.toContain("Sem porcentagem");
  });

  it("falsas: a base escrita, com falsas e de teste", () => {
    const fake = view.fakeCards.find((c) => c.id === "FAKE_QUICK")!;
    expect(fake.caption).toBe("15,8% das 19 vagas do período, com falsas e de teste");
    expect(fake.details.calc).toContain("3 ÷ 19");
  });
});

describe("API antiga (sem a conta das válidas): a tela de antes", () => {
  it("os cards e o destino seguem sobre as oficiais, sem falar em válidas", () => {
    const old = data(serviceDateBlock(MONTH_PERIOD));
    const cards = buildPeriodGroups(old).flatMap((g) => g.cards);
    expect(cards.find((c) => c.id === "SD-COMPLETED")!.caption).toBe("60,0% do total");
    expect(JSON.stringify(cards)).not.toContain("válida");
    const view = buildVacancyOutcomeView(old)!;
    expect(view.officialGroups[0].base).toBeUndefined();
    expect(view.fakeCards[0].caption).toBe("14,3% das vagas do período");
  });

  it("conta pela metade (um grupo sem o campo) também cai na tela de antes", () => {
    const svc = serviceDateBlockWithValid();
    const half = { ...svc, groups: svc.groups.map((g, i) => (i === 0 ? { ...g, inValid: undefined } : g)) };
    expect(card("SD-COMPLETED", half).caption).toBe("40,0% do total");
  });
});
