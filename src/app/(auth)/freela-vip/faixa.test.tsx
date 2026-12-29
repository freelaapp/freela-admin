import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ cycle: vi.fn(), board: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams: () => ({ cycleId: "c" }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/modules/admin/infrastructure/freela-vip-api", async (orig) => ({
  ...(await orig<object>()),
  getVipCycle: h.cycle,
  getVipKanban: h.board,
}));
vi.mock("@/modules/admin/application/use-freela-vip", async (orig) => ({
  ...(await orig<object>()),
  useVipRole: () => ({ canAdmin: true, readOnly: false }),
}));
vi.mock("@/modules/admin/application/use-contractor-options", () => ({ useContractorNames: () => ({ labelOf: () => "Loja" }) }));
vi.mock("./_components/vip-guard", () => ({ VipGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("./_components/rede-select", () => ({ cycleStoreIds: () => [], redesLabel: () => "Rede" }));
vi.mock("./_components/preselected-tab", () => ({ PreselectedTab: () => null }));
vi.mock("./_components/funnel-board", () => ({ FunnelBoard: () => null }));
vi.mock("./_components/indicators-tab", () => ({ IndicatorsTab: () => null }));
vi.mock("./_components/invites-tab", () => ({ InvitesTab: () => null }));
vi.mock("./_components/store-group-card", () => ({ StoreGroupCard: () => null }));

import CyclePage from "./[cycleId]/page";

const card = (id: string, source: "BASE" | "LINK") => ({ id, status: "FORM_STARTED", source });
const column = (stage: string, count: number, cards: ReturnType<typeof card>[] = []) => ({ stage, title: stage, count, cards });
/** Quadro em páginas: 70 começaram o formulário, só 1 cartão veio. */
const paged = {
  columns: [column("INVITED", 10), column("FORM_STARTED", 70, [card("a", "BASE")]), column("WAITLIST", 7)],
};
/** Funil inteiro, mais velho: a lista de espera dele ainda não mudou. */
const full = {
  columns: [
    column("INVITED", 10),
    column("FORM_STARTED", 70, [card("a", "BASE"), card("b", "BASE"), card("c", "LINK")]),
    column("WAITLIST", 3),
  ],
};

const mount = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CyclePage />
    </QueryClientProvider>,
  );
};
const strip = () => screen.findByRole("region", { name: "O que fazer agora" });

describe("Freela VIP: 'O que fazer agora' com o quadro em páginas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.cycle.mockResolvedValue({
      id: "c", name: "Ciclo", cities: [], roles: [], targetVacancies: 1, invitesPerVacancy: 1,
      startsAt: "2026-12-01", endsAt: "2026-12-31", linkOpen: false, active: true, backgroundJustification: null,
    });
    h.board.mockImplementation(async (_id: string, limit?: number) => (limit ? paged : full));
  });
  afterEach(cleanup);

  it("os totais vêm do quadro que recarrega; o funil inteiro só conta quem veio da base", async () => {
    mount();
    const region = await strip();
    expect(await within(region).findByRole("button", { name: "12 convites sem resposta" })).toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "7 na lista de espera" })).toBeInTheDocument();
  });

  it("a faixa não some enquanto o funil inteiro carrega, nem mostra contagem pela metade", async () => {
    h.board.mockImplementation((_id: string, limit?: number) => (limit ? Promise.resolve(paged) : new Promise(() => {})));
    mount();
    const region = await strip();
    expect(within(region).getByRole("button", { name: "7 na lista de espera" })).toBeInTheDocument();
    expect(within(region).queryByRole("button", { name: /convites sem resposta/ })).not.toBeInTheDocument();
    expect(within(region).getByText("Contando os convites sem resposta…")).toBeInTheDocument();
  });

  it("se o funil inteiro falhar, diz que não contou os convites", async () => {
    h.board.mockImplementation(async (_id: string, limit?: number) => {
      if (limit) return paged;
      throw new Error("rede");
    });
    mount();
    expect(await screen.findByText("Não conseguimos contar os convites sem resposta.")).toBeInTheDocument();
  });
});
