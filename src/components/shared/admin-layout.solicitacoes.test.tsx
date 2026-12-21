import "@testing-library/jest-dom";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  pathname: "/dashboard",
  supportRequestsEnabled: false,
  supportRequestsAskedWith: [] as boolean[],
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@/modules/admin/application/use-map-enabled", () => ({
  useMapEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-address-review", () => ({
  useAddressReviewEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: (enabled: boolean) => {
    state.supportRequestsAskedWith.push(enabled);
    return { enabled: state.supportRequestsEnabled, isLoading: false };
  },
}));
vi.mock("@/modules/admin/application/use-new-vacancy-chime", () => ({
  useNewVacancyChime: () => ({ ativo: false, alternar: () => {}, bloqueado: false }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna", email: "bruna@freela.test" },
    logout: () => {},
    isSuperAdmin: false,
    hasPermission: (p: string) => state.permissions.includes(p),
  }),
}));

import { AdminLayout } from "./admin-layout";

function renderLayout() {
  return render(
    <AdminLayout>
      <div />
    </AdminLayout>,
  );
}

/** Itens do menu lateral, na ordem em que aparecem. */
function menuLinks(): string[] {
  return screen
    .getAllByRole("navigation")
    .flatMap((nav) => within(nav).queryAllByRole("link").map((a) => a.textContent ?? ""));
}

/** O item do menu pelo destino (o nome "Solicitações" não se confunde com outro item). */
function menuLink(href: string): HTMLElement | undefined {
  return screen
    .getAllByRole("navigation")
    .flatMap((nav) => within(nav).queryAllByRole("link"))
    .find((a) => a.getAttribute("href") === href);
}

const ACTIVE = "bg-[#eca826]";

// Vários arquivos de teste no mesmo processo (singleFork): a limpeza automática da Testing Library
// só se registra para o primeiro deles. Aqui ela é pedida às claras, para valer em qualquer ordem.
afterEach(() => {
  cleanup();
});

describe("menu do painel: Solicitações (cartão 410d1ab9)", () => {
  beforeEach(() => {
    state.permissions = ["JOBS"];
    state.pathname = "/dashboard";
    state.supportRequestsEnabled = true;
    state.supportRequestsAskedWith = [];
  });

  it("ligadas na API: aparece para quem tem Vagas, logo abaixo da Fila do suporte", () => {
    renderLayout();
    const link = menuLink("/fila-do-suporte/solicitacoes");
    expect(link).toHaveTextContent("Solicitações");
    const labels = menuLinks();
    expect(labels.indexOf("Solicitações")).toBe(labels.indexOf("Fila do suporte") + 1);
    // Quem tem Vagas pergunta à API se está ligado.
    expect(state.supportRequestsAskedWith).toContain(true);
  });

  it("chave da API desligada (FEATURE_DISABLED): o item some; a Fila do suporte continua", () => {
    state.supportRequestsEnabled = false;
    renderLayout();
    expect(menuLink("/fila-do-suporte/solicitacoes")).toBeUndefined();
    expect(menuLinks()).not.toContain("Solicitações");
    expect(menuLink("/fila-do-suporte")).toBeDefined();
  });

  it("sem a permissão de Vagas: não aparece e nem pergunta à API", () => {
    state.permissions = ["FINANCE"];
    renderLayout();
    expect(menuLink("/fila-do-suporte/solicitacoes")).toBeUndefined();
    expect(state.supportRequestsAskedWith.every((asked) => asked === false)).toBe(true);
  });

  it("na tela das Solicitações só o item dela acende; a Fila do suporte fica apagada", () => {
    state.pathname = "/fila-do-suporte/solicitacoes";
    renderLayout();
    expect(menuLink("/fila-do-suporte/solicitacoes")).toHaveClass(ACTIVE);
    expect(menuLink("/fila-do-suporte")).not.toHaveClass(ACTIVE);
  });

  it("na Fila do suporte só a Fila acende; Solicitações fica apagada", () => {
    state.pathname = "/fila-do-suporte";
    renderLayout();
    expect(menuLink("/fila-do-suporte")).toHaveClass(ACTIVE);
    expect(menuLink("/fila-do-suporte/solicitacoes")).not.toHaveClass(ACTIVE);
  });

  it("dentro de uma conversa a Fila do suporte também não acende", () => {
    state.pathname = "/fila-do-suporte/solicitacoes/req-1";
    renderLayout();
    expect(menuLink("/fila-do-suporte")).not.toHaveClass(ACTIVE);
  });
});
