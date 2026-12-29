import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ page: vi.fn(), all: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/vagas-fixas",
}));
vi.mock("@/modules/admin/infrastructure/fixed-jobs-api", async (orig) => ({
  ...(await orig<object>()),
  getFixedJobPostsPage: h.page,
  getAdminFixedJobs: h.all,
}));
vi.mock("@/modules/admin/application/use-admin-consultants", () => ({ useAdminConsultants: () => ({ data: [] }) }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: false, hasPermission: () => true }) }));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import VagasFixasPage from "../page";

const post = (id: string, over: Record<string, unknown> = {}) => ({
  id, contractorUserId: "u1", title: "Vaga", role: "Cumim", category: null, companyName: `Bar ${id}`,
  location: "Osasco/SP", status: "OPEN", salaryMinInCents: null, salaryMaxInCents: null,
  closeReason: null, closedAt: null, expiresAt: null, createdAt: "2026-12-20T12:00:00.000Z", applicationCount: 2, ...over,
});

describe("Vagas fixas: lista em páginas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.page.mockResolvedValue({ data: [post("1")], page: { limit: 50, nextCursor: null }, total: { value: 1, approx: false } });
    h.all.mockResolvedValue([post("1"), post("2", { applicationCount: 0 })]);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <VagasFixasPage />
      </QueryClientProvider>,
    );
  });
  afterEach(cleanup);

  it("situação e busca vão para a API, e a lista inteira não é pedida", async () => {
    await screen.findAllByText("Bar 1");
    fireEvent.click(screen.getByRole("radio", { name: "Encerradas" }));
    await waitFor(() => expect(h.page).toHaveBeenLastCalledWith(expect.objectContaining({ status: "CLOSED" })));
    const field = screen.getByRole("textbox", { name: "Buscar" });
    fireEvent.change(field, { target: { value: "bar" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(h.page).toHaveBeenLastCalledWith(expect.objectContaining({ q: "bar" })));
    expect(h.all).not.toHaveBeenCalled();
  });

  it("'sem candidato' continua olhando todas as vagas", async () => {
    await screen.findAllByText("Bar 1");
    fireEvent.click(screen.getByRole("checkbox", { name: "Só vagas abertas sem candidato" }));
    expect((await screen.findAllByText("Bar 2")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Bar 1")).not.toBeInTheDocument();
    expect(screen.getByText(/1 vaga\(s\) aberta\(s\) sem nenhum candidato/)).toBeInTheDocument();
  });
});
