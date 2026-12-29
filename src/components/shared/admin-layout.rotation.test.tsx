import "@testing-library/jest-dom";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ permissions: [] as string[] }));

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
// Integração (mapa-vagas): o menu passou a ler a chave do Mapa por useQuery; aqui fica desligada,
// como no admin-layout.test.tsx do próprio ramo do mapa.
vi.mock("@/modules/admin/application/use-map-enabled", () => ({
  useMapEnabled: () => ({ enabled: false, isLoading: false }),
}));
// Lote 01/12, item 7: o menu também lê a chave de "Endereços a conferir" por useQuery; aqui desligada.
vi.mock("@/modules/admin/application/use-address-review", () => ({
  useAddressReviewEnabled: () => ({ enabled: false, isLoading: false }),
}));
// Cartão 410d1ab9: o menu também lê a chave das Solicitações por useQuery; aqui desligada.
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
    hasPermission: (p: string) => auth.permissions.includes(p),
  }),
}));

import { AdminLayout } from "./admin-layout";

// Explícito: com um processo só (singleFork), o cleanup automático vale só no primeiro arquivo.
afterEach(cleanup);

describe("menu do painel: Rodízio (F3)", () => {
  beforeEach(() => {
    auth.permissions = [];
  });

  it("aparece para quem tem a permissão de Vagas", () => {
    auth.permissions = ["JOBS"];
    render(<AdminLayout><div /></AdminLayout>);
    expect(screen.getAllByRole("link", { name: /Rodízio/ })[0]).toHaveAttribute("href", "/rodizio");
  });

  it("some para quem não tem a permissão de Vagas", () => {
    auth.permissions = ["FINANCE"];
    render(<AdminLayout><div /></AdminLayout>);
    expect(screen.queryByRole("link", { name: /Rodízio/ })).not.toBeInTheDocument();
  });

  it("não reusa o ícone de 'Campanhas automáticas' (Repeat)", () => {
    auth.permissions = ["JOBS", "REFERRALS"];
    render(<AdminLayout><div /></AdminLayout>);
    const icon = (label: RegExp) => screen.getAllByRole("link", { name: label })[0].querySelector("svg")?.getAttribute("class") ?? "";
    expect(icon(/Rodízio/)).not.toBe(icon(/Campanhas automáticas/));
  });
});
