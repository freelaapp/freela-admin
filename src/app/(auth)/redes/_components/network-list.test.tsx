import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NetworkList } from "./network-list";

const network = {
  organizationId: "org1",
  name: "The Best Açaí",
  owner: { userId: "u1", name: "Santana", email: "dono@thebest.com" },
  planCode: "ENTERPRISE",
  storeCount: 2,
  feeWaiver: { active: true, endsAt: "2026-12-08T02:59:59.999Z", untilDate: "2026-12-07" },
  stores: [
    { storeId: "s1", name: "Santana", cnpj: "11.222.333/0001-81", city: "São Paulo", uf: "SP", isActive: true, isMatriz: true },
    { storeId: "s2", name: "Tatuapé", cnpj: null, city: null, uf: null, isActive: false, isMatriz: false },
  ],
};

const hook = {
  data: { items: [network], page: 1, pageSize: 20, total: 1 } as { items: unknown[]; page: number; pageSize: number; total: number } | undefined,
  isLoading: false,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
};
const useNetworkList = vi.fn((_params: { search: string; page: number }) => hook);
vi.mock("@/modules/admin/application/use-admin-networks", () => ({ useNetworkList: (p: { search: string; page: number }) => useNetworkList(p) }));

beforeEach(() => {
  hook.data = { items: [network], page: 1, pageSize: 20, total: 1 };
  hook.isLoading = false;
  hook.isError = false;
  useNetworkList.mockClear();
});

describe("NetworkList", () => {
  it("mostra o cartão da rede e expande as lojas", () => {
    render(<NetworkList onOpenNetwork={vi.fn()} />);
    expect(screen.getByText("The Best Açaí")).toBeTruthy();
    expect(screen.getByText(/dono@thebest.com/)).toBeTruthy();
    expect(screen.getByText("2 loja(s)")).toBeTruthy();
    expect(screen.getByText(/Sem taxa · turnos até 07\/12/)).toBeTruthy();
    expect(screen.queryByText("Tatuapé")).toBeNull();
    fireEvent.click(screen.getByText("Ver lojas"));
    expect(screen.getByText("Tatuapé")).toBeTruthy();
    expect(screen.getByText("inativa")).toBeTruthy();
    expect(screen.getByText(/São Paulo\/SP · 11\.222\.333\/0001-81/)).toBeTruthy();
  });

  it("'Abrir rede' chama o detalhe com o id da organização", () => {
    const onOpen = vi.fn();
    render(<NetworkList onOpenNetwork={onOpen} />);
    fireEvent.click(screen.getByText("Abrir rede"));
    expect(onOpen).toHaveBeenCalledWith("org1");
  });

  it("carregando, vazio (com e sem busca) e erro com nova tentativa", () => {
    hook.isLoading = true;
    hook.data = undefined;
    const { rerender } = render(<NetworkList onOpenNetwork={vi.fn()} />);
    expect(screen.getByText(/Carregando as redes/)).toBeTruthy();

    hook.isLoading = false;
    hook.data = { items: [], page: 1, pageSize: 20, total: 0 };
    rerender(<NetworkList onOpenNetwork={vi.fn()} />);
    expect(screen.getByText(/Nenhuma rede cadastrada ainda/)).toBeTruthy();

    hook.isError = true;
    rerender(<NetworkList onOpenNetwork={vi.fn()} />);
    fireEvent.click(screen.getByText("Tentar de novo"));
    expect(hook.refetch).toHaveBeenCalled();
  });

  it("busca com atraso e volta para a página 1", async () => {
    vi.useFakeTimers();
    render(<NetworkList onOpenNetwork={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Buscar rede"), { target: { value: " best " } });
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(useNetworkList).toHaveBeenLastCalledWith({ search: "best", page: 1 });
    vi.useRealTimers();
  });

  it("plano novo sai com o nome que a API mandou", () => {
    hook.data = {
      items: [{ ...network, planCode: "PREMIUM_30", display: { name: "Premium 30" } }],
      page: 1,
      pageSize: 20,
      total: 1,
    };
    render(<NetworkList onOpenNetwork={vi.fn()} />);
    expect(screen.getByText("Premium 30")).toBeTruthy();
    expect(screen.queryByText("PREMIUM_30")).toBeNull();
  });

  it("código novo sem o nome na API: nunca mostra o nome da rede no lugar do plano", () => {
    hook.data = { items: [{ ...network, planCode: "PREMIUM_30" }], page: 1, pageSize: 20, total: 1 };
    render(<NetworkList onOpenNetwork={vi.fn()} />);
    expect(screen.getByText("PREMIUM_30")).toBeTruthy();
    expect(screen.getAllByText("The Best Açaí")).toHaveLength(1);
  });
});
