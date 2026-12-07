import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ granted: [] as string[] }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: (p: string) => auth.granted.includes(p) }),
}));
const path = vi.hoisted(() => ({ value: "/configuracoes" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.value }));

import ConfiguracoesLayout from "../layout";

describe("layout de Configurações", () => {
  beforeEach(() => {
    auth.granted = [];
    path.value = "/configuracoes";
  });

  it("mostra as 3 abas, cada uma com o seu endereço, e os filhos", () => {
    render(<ConfiguracoesLayout><p>filho</p></ConfiguracoesLayout>);
    expect(screen.getByRole("link", { name: "Mensagens" })).toHaveAttribute("href", "/configuracoes");
    expect(screen.getByRole("link", { name: "Regras" })).toHaveAttribute("href", "/configuracoes/regras");
    expect(screen.getByRole("link", { name: "Contato" })).toHaveAttribute("href", "/configuracoes/contato");
    expect(screen.getByText("filho")).toBeInTheDocument();
    expect(screen.getByText("Mensagens automáticas, regras e contato do suporte.")).toBeInTheDocument();
  });

  it.each([
    ["/configuracoes", "Mensagens"],
    ["/configuracoes/regras", "Regras"],
    ["/configuracoes/contato", "Contato"],
  ])("em %s só a aba %s fica ativa (aria-current)", (p, tab) => {
    path.value = p;
    render(<ConfiguracoesLayout><p>filho</p></ConfiguracoesLayout>);
    const current = screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current.map((l) => l.textContent)).toEqual([tab]);
  });

  it("o link das aulas só aparece com a permissão ORIENTATION", () => {
    const { unmount } = render(<ConfiguracoesLayout><p>filho</p></ConfiguracoesLayout>);
    expect(screen.queryByRole("link", { name: /Orientação de uso › Configurações/ })).not.toBeInTheDocument();
    unmount();
    auth.granted = ["ORIENTATION"];
    render(<ConfiguracoesLayout><p>filho</p></ConfiguracoesLayout>);
    expect(screen.getByRole("link", { name: /Orientação de uso › Configurações/ })).toHaveAttribute(
      "href",
      "/onboarding/configuracoes",
    );
  });
});
