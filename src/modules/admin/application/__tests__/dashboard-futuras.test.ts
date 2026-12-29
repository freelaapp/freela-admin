import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn() }),
}));

import { getDashboardIndicators } from "../../infrastructure/dashboard-api";
import { buildBusinessCards } from "../dashboard-business-presentation";
import { buildPeriodGroups } from "../dashboard-presentation";
import { indicatorsPayload } from "./dashboard-indicators.fixture";
import { serviceDateBlockWithValid } from "./dashboard-service-date.fixture";

// Cartão ddc518f7, item 4: "66 futuras" num card e "63" em outro. A diferença eram 3 já canceladas.

const load = async (valid: object) => {
  get.mockResolvedValue({ data: { data: indicatorsPayload({ valid }) } });
  return getDashboardIndicators({ period: "this_month" });
};
const validCard = async (valid: object) =>
  buildBusinessCards(await load(valid)).find((c) => c.id === "B-VALID")!;

/** Os cards de vagas pela data do serviço, com a conta das válidas dizendo 66 futuras e 63 sem canceladas. */
function serviceCards(extra: { futureExcluded: number; futureValid?: number }) {
  const svc = serviceDateBlockWithValid();
  Object.assign(svc.valid!.current, extra);
  return buildPeriodGroups({
    generatedAt: "2026-11-17T13:00:00.000Z",
    totals: {},
    indicators: {},
    vacanciesByServiceDate: svc,
  }).flatMap((g) => g.cards);
}

beforeEach(() => get.mockReset());

describe("dashboard: o mesmo número de futuras", () => {
  it("o card das válidas usa as futuras sem as canceladas e diz quantas ficaram de fora", async () => {
    const c = await validCard({ futureExcluded: 66, futureValid: 63 });
    expect(c.caption).toContain("63 futuras fora da conta");
    expect(c.caption).not.toContain("66");
    expect(c.details.calc).toContain("Outras 3 futuras já foram canceladas");
  });

  it("API sem `futureValid`: como hoje", async () => {
    const c = await validCard({ futureExcluded: 66 });
    expect(c.caption).toContain("66 futuras fora da conta");
    expect(c.details.calc).not.toContain("canceladas e não entram");
  });

  it("sem a lista por motivo (API de 02/12), também usa o número sem canceladas", async () => {
    const c = await validCard({ futureExcluded: 66, futureValid: 63, notCompleted: undefined });
    expect(c.caption).toContain("63 futuras fora da conta");
  });

  it("o total do período diz o mesmo número", () => {
    const total = serviceCards({ futureExcluded: 66, futureValid: 63 }).find((c) => c.id === "SD-TOTAL")!;
    expect(total.details.calc).toContain(
      "63 oficiais ainda não começaram (fora as já canceladas) e ficam fora da base até a hora do serviço",
    );
    expect(total.details.calc).not.toContain("66 oficiais");
  });

  // "Ainda vão acontecer" não é o mesmo recorte: tem a que já passou da hora e não tem a futura já
  // dada como sem freelancer. A conta explica a diferença.
  it("'Ainda vão acontecer': diz quantas ainda não começaram e por que não bate com as 63", () => {
    const upcoming = serviceCards({ futureExcluded: 66, futureValid: 63 }).find((c) => c.id === "SD-UPCOMING")!;
    expect(upcoming.value).toBe("3");
    expect(upcoming.details.calc).toContain("2 ainda não começaram");
    expect(upcoming.details.calc).toContain(
      "O card “Concluídas sobre vagas válidas” conta 63 futuras sem as canceladas: as outras 61 ainda não chegaram na hora e já aparecem em outro grupo",
    );
  });

  it("'Ainda vão acontecer' com o mesmo número: sem a ressalva", () => {
    const upcoming = serviceCards({ futureExcluded: 4, futureValid: 2 }).find((c) => c.id === "SD-UPCOMING")!;
    expect(upcoming.details.calc).not.toContain("outro grupo");
  });
});
