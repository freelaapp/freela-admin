import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post: vi.fn(), patch: vi.fn() }),
}));

import { getDashboardIndicators } from "../../infrastructure/dashboard-api";
import { buildBusinessCards } from "../dashboard-business-presentation";
import { indicatorsPayload } from "./dashboard-indicators.fixture";

// Cartão ddc518f7, item 5: "0 liberados" é sempre zero enquanto a aula não está em uso.

const card = async (conversionExtra: object) => {
  get.mockResolvedValue({ data: { data: indicatorsPayload({ conversionExtra }) } });
  const ind = await getDashboardIndicators({ period: "this_month" });
  return buildBusinessCards(ind).find((c) => c.id === "B-CONV-FL")!;
};
const texto = (c: Awaited<ReturnType<typeof card>>) => `${c.caption} ${c.details.calc} ${c.details.source}`;

beforeEach(() => get.mockReset());

describe("conversão do freelancer e a etapa da aula", () => {
  it("aula fora de uso: sem o passo 'liberados'", async () => {
    const c = await card({ orientationInUse: false });
    expect(c.caption).toBe("10 cadastrados → 2 de 10 (20,0%) com o 1º serviço");
    expect(texto(c)).not.toMatch(/liberad|orientação/i);
  });

  it.each([
    ["aula em uso", { orientationInUse: true }],
    ["API sem o campo", {}],
    ["campo malformado", { orientationInUse: "não sei" }],
  ])("%s: o passo aparece", async (_nome, extra) => {
    const c = await card(extra);
    expect(c.caption).toContain("liberados");
    expect(c.details.calc).toContain("Liberados (aula/orientação aprovada)");
  });
});
