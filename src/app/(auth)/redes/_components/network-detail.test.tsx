import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { NetworkDetailView } from "./network-detail";

const detail = {
  organizationId: "org1",
  name: "Açaí Exemplo",
  document: null,
  owner: { userId: "u1", storeId: "s0", displayName: "Matriz", planCode: "ENTERPRISE", hasMultiStore: true },
  storeCount: 1,
  stores: [
    {
      storeId: "s0", contractorUserId: "u1", name: "Matriz", displayName: "Matriz", cnpj: "11222333000181", city: "SP", uf: "SP",
      planCode: "ENTERPRISE", planStatus: "ACTIVE", feeWaiver: null, effectiveFeePercent: 0, isMatriz: true, isActive: true, hasOwnLogin: true,
    },
  ],
};

const hook = { data: detail as typeof detail | undefined, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() };
vi.mock("@/modules/admin/application/use-admin-networks", () => ({ useNetworkDetail: () => hook }));
vi.mock("./fee-waiver-dialog", () => ({
  FeeWaiverDialog: (p: { initialSelected?: string[]; initialNote?: string }) => (
    <div data-testid="grant">{p.initialNote}|{(p.initialSelected ?? []).join(",")}</div>
  ),
  RevokeFeeWaiverDialog: () => null,
}));
vi.mock("./network-wizard", () => ({
  NetworkWizard: (p: { onOpenNetwork: (id: string, o?: { openWaiver?: boolean; storeIds?: string[] }) => void }) => (
    <button onClick={() => p.onOpenNetwork("org1", { openWaiver: true, storeIds: ["n1", "n2"] })}>fim</button>
  ),
}));

beforeEach(() => {
  cleanup();
  hook.isFetching = false;
  hook.refetch = vi.fn().mockResolvedValue({});
});

describe("NetworkDetailView: diálogo da semana sem taxa", () => {
  it("abre quando openWaiver chega depois da montagem e só com a lista já atualizada", () => {
    const onConsumed = vi.fn();
    hook.isFetching = true;
    const { rerender } = render(<NetworkDetailView organizationId="org1" onBack={vi.fn()} onOpenNetwork={vi.fn()} />);
    rerender(<NetworkDetailView organizationId="org1" openWaiver onWaiverConsumed={onConsumed} onBack={vi.fn()} onOpenNetwork={vi.fn()} />);
    expect(screen.queryByTestId("grant")).toBeNull(); // refazendo a busca: espera
    hook.isFetching = false;
    rerender(<NetworkDetailView organizationId="org1" openWaiver onWaiverConsumed={onConsumed} onBack={vi.fn()} onOpenNetwork={vi.fn()} />);
    expect(screen.getByTestId("grant").textContent).toBe("Teste da rede|");
    expect(onConsumed).toHaveBeenCalledTimes(1);
  });

  it("fim do assistente em 'Adicionar lojas' abre o diálogo só com as lojas criadas", async () => {
    render(<NetworkDetailView organizationId="org1" onBack={vi.fn()} onOpenNetwork={vi.fn()} />);
    await act(async () => screen.getByText("Adicionar lojas").click());
    await act(async () => screen.getByText("fim").click());
    expect(hook.refetch).toHaveBeenCalled();
    expect(screen.getByTestId("grant").textContent).toBe("Teste da rede|n1,n2");
  });
});

describe("NetworkDetailView: planos novos", () => {
  const original = detail.stores[0];
  const nova = {
    ...original,
    planCode: "PREMIUM_15",
    effectiveFeePercent: 20,
    priceTable: "nova_v2",
    display: { name: "Premium 15", feeLabel: "Sem taxa dentro da cota; acima dela, R$ 14,90" },
  };
  const show = (store: object, owner: object = {}) => {
    hook.data = { ...detail, owner: { ...detail.owner, ...owner }, stores: [store] } as typeof detail;
    render(<NetworkDetailView organizationId="org1" onBack={vi.fn()} onOpenNetwork={vi.fn()} />);
  };
  afterEach(() => {
    hook.data = detail;
    cleanup();
  });

  it("loja nova: plano e taxa com o texto da API, sem porcentagem", () => {
    show(nova, { planCode: "PREMIUM_15", display: { name: "Premium 15" } });
    expect(screen.getByText("Premium 15")).toBeTruthy();
    expect(screen.getByText("Sem taxa dentro da cota; acima dela, R$ 14,90")).toBeTruthy();
    expect(screen.getByText(/matriz no plano Premium 15/)).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("loja nova sem o texto e com semana sem taxa: diz que a taxa é em reais", () => {
    show({ ...nova, display: undefined, feeWaiver: { endsAt: "2026-12-08T02:59:59.999Z", untilDate: "2026-12-07" } });
    expect(screen.getByText("Tabela nova: taxa em reais")).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("código novo sem o nome na API: nunca mostra o nome da loja no lugar do plano", () => {
    show({ ...nova, display: undefined, displayName: "Loja Centro", name: "Loja Centro" });
    expect(screen.getByText("PREMIUM_15")).toBeTruthy();
    expect(screen.getAllByText("Loja Centro")).toHaveLength(1);
  });

  it("rede antiga: igual", () => {
    show(original);
    expect(screen.getByText("Premium")).toBeTruthy();
    expect(screen.getByText("0%")).toBeTruthy();
  });
});
