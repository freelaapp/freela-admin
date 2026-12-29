import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ options: vi.fn(), create: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => ({ getContractorOptions: h.options }));
vi.mock("@/modules/admin/application/use-admin-coupons", () => ({
  useCoupons: () => ({
    data: ["u-br", "u-casa", "u-sumiu"].map((userId, i) => ({
      id: `cp${i}`,
      code: `CUPOM${i}`,
      discountType: "PERCENT",
      percentOff: 10,
      contractorUserId: userId,
      singleUse: true,
      redeemedAt: null,
      expiresAt: null,
      active: true,
    })),
    isLoading: false,
  }),
  useCouponMutations: () => ({
    create: { mutateAsync: h.create, isPending: false },
    deactivate: { mutate: vi.fn(), isPending: false },
  }),
}));

import CuponsPage from "../page";

const option = (userId: string, name: string) => ({
  id: `c-${userId}`, userId, name, contactName: null, city: "Osasco", uf: "SP",
});

describe("Cupons com o seletor de empresa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.options.mockImplementation(async (product: string, { ids }: { ids?: string[] }) => {
      const rows = product === "br" ? [option("u-br", "Bar Exemplo")] : [option("u-casa", "Casa Modelo")];
      return { data: ids ? rows.filter((r) => ids.includes(r.userId)) : rows, hasMore: false };
    });
  });
  afterEach(cleanup);

  const renderPage = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CuponsPage />
      </QueryClientProvider>,
    );

  it("a tabela pede só os nomes dos cupons, nos dois produtos, e nunca mostra o código da conta", async () => {
    renderPage();
    expect(await screen.findByText("Bar Exemplo · Osasco/SP")).toBeInTheDocument();
    expect(screen.getByText("Casa Modelo · Osasco/SP")).toBeInTheDocument();
    expect(screen.getByText("Empresa não encontrada (pode ter sido excluída)")).toBeInTheDocument();
    expect(screen.queryByText("u-sumiu")).not.toBeInTheDocument();
    expect(h.options).toHaveBeenCalledWith("br", { ids: ["u-br", "u-casa", "u-sumiu"] }, expect.anything());
    expect(h.options).toHaveBeenCalledWith("casa", { ids: ["u-br", "u-casa", "u-sumiu"] }, expect.anything());
  });

  it("o cupom novo vai com a conta da empresa escolhida", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));
    fireEvent.change(screen.getByPlaceholderText("BEMVINDO10"), { target: { value: "natal" } });
    fireEvent.focus(screen.getByRole("combobox", { name: "Empresa" }));
    fireEvent.click(await screen.findByRole("option", { name: /Casa Modelo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Criar cupom" }));
    await waitFor(() => expect(h.create).toHaveBeenCalled());
    expect(h.create.mock.calls[0][0]).toMatchObject({ code: "NATAL", contractorUserId: "u-casa" });
  });

  it("o Freela em Casa fora do ar: os nomes do Bares continuam, e o seletor avisa e deixa escolher", async () => {
    h.options.mockImplementation(async (product: string) => {
      if (product === "casa") throw new Error("fora");
      return { data: [option("u-br", "Bar Exemplo")], hasMore: false };
    });
    renderPage();
    expect(await screen.findByText("Bar Exemplo · Osasco/SP")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Novo cupom/ }));
    fireEvent.focus(screen.getByRole("combobox", { name: "Empresa" }));
    expect(await screen.findByText("Não conseguimos buscar no Freela em Casa.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Bar Exemplo/ })).toBeInTheDocument();
  });
});
