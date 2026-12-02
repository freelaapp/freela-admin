import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { NetworkDetailView } from "./network-detail";

const detail = {
  organizationId: "org1",
  name: "The Best Açaí",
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
