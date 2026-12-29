import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ page: vi.fn(), lead: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/parcerias",
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/infrastructure/partnerships-api", async (orig) => ({
  ...(await orig<object>()),
  getAdminPartnerships: async () => [
    { id: "p1", name: "Colibri", code: "COLIBRI", city: null, uf: null, isActive: true, referralsCount: 2, createdAt: "2026-10-01T12:00:00.000Z" },
  ],
  getAdLeadsPage: h.page,
  getAdLead: h.lead,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import ParceriasPage from "../page";

const lead = (over: Record<string, unknown> = {}) => ({
  id: "l1", name: "Ana Modelo", email: "ana@exemplo.com", phone: "11900000001", documentMasked: "***.456.789-**",
  registered: false, source: "AD_CLICK", clicksCount: 3, advertisementTitle: null,
  firstClickedAt: "2026-12-01T12:00:00.000Z", lastClickedAt: "2026-12-02T12:00:00.000Z", ...over,
});

async function open() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ParceriasPage />
    </QueryClientProvider>,
  );
  fireEvent.click((await screen.findAllByTitle("Ver quem clicou no anúncio"))[0]);
}

describe("Parcerias: quem clicou no anúncio, em páginas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.page.mockResolvedValue({ data: [lead()], page: { limit: 50, nextCursor: null }, total: { value: 1, approx: false } });
    h.lead.mockResolvedValue({ ...lead(), cpf: "123.456.789-09", cnpj: null });
  });
  afterEach(cleanup);

  it("pede a página da parceria; o CPF vem mascarado e só inteiro em 'Ver documento'", async () => {
    await open();
    expect((await screen.findAllByText("***.456.789-**")).length).toBeGreaterThan(0);
    expect(h.page).toHaveBeenCalledWith(expect.objectContaining({ partnershipId: "p1", limit: 50 }));
    expect(screen.queryByText("123.456.789-09")).not.toBeInTheDocument();
    expect(h.lead).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Ver documento de Ana Modelo" })[0]);
    expect((await screen.findAllByText("123.456.789-09")).length).toBeGreaterThan(0);
    expect(h.lead).toHaveBeenCalledWith("l1");
  });

  it("CNPJ vem inteiro e não tem botão", async () => {
    h.page.mockResolvedValue({ data: [lead({ documentMasked: "12.345.678/0001-90" })], page: { limit: 50, nextCursor: null }, total: { value: 1, approx: false } });
    await open();
    expect((await screen.findAllByText("12.345.678/0001-90")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Ver documento/ })).not.toBeInTheDocument();
  });

  it("a busca e o filtro de cadastro vão para a API", async () => {
    await open();
    await screen.findAllByText("Ana Modelo");
    fireEvent.click(screen.getByRole("radio", { name: "Sem cadastro" }));
    await waitFor(() => expect(h.page).toHaveBeenLastCalledWith(expect.objectContaining({ registered: "false" })));
    const field = screen.getByRole("textbox", { name: "Buscar" });
    fireEvent.change(field, { target: { value: "ana" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(h.page).toHaveBeenLastCalledWith(expect.objectContaining({ q: "ana", registered: "false" })));
  });
});
