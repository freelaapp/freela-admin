import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("@/modules/admin/application/use-map-enabled", () => ({
  useMapEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-address-review", () => ({
  useAddressReviewEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-new-vacancy-chime", () => ({
  useNewVacancyChime: () => ({ ativo: false, alternar: () => {}, bloqueado: false }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna", email: "bruna@freela.test" },
    logout: () => {},
    isSuperAdmin: false,
    hasPermission: () => false,
  }),
}));

import { AdminLayout } from "./admin-layout";

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminLayout>
        <div />
      </AdminLayout>
    </QueryClientProvider>,
  );

afterEach(cleanup);

describe("barra do topo: busca", () => {
  it("em Serviços, o campo busca de verdade (para qualquer admin)", () => {
    nav.pathname = "/dashboard";
    mount();
    expect(screen.getByRole("combobox", { name: "Buscar no painel" })).toHaveAttribute(
      "placeholder",
      "Buscar empresas, freelancers, vagas e usuários",
    );
  });

  it.each(["/fretes", "/entregas"])("em %s não há busca: a rota só olha Serviços", (pathname) => {
    nav.pathname = pathname;
    mount();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Buscar/)).not.toBeInTheDocument();
  });
});
