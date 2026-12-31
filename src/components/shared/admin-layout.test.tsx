import "@testing-library/jest-dom";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  permissions: [] as string[],
  mapEnabled: false,
  superAdmin: false,
  addressReviewEnabled: false,
  addressReviewAskedWith: [] as boolean[],
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
vi.mock("@/modules/admin/application/use-map-enabled", () => ({
  useMapEnabled: () => ({ enabled: auth.mapEnabled, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-address-review", () => ({
  useAddressReviewEnabled: (enabled: boolean) => {
    auth.addressReviewAskedWith.push(enabled);
    return { enabled: auth.addressReviewEnabled, isLoading: false };
  },
}));
// Cartão 410d1ab9: o menu também lê a chave das Solicitações por useQuery; aqui desligada (o item
// tem teste próprio em admin-layout.solicitacoes.test.tsx).
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-new-vacancy-chime", () => ({
  useNewVacancyChime: () => ({
    ativo: false,
    alternar: () => {},
    bloqueado: false,
  }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna", email: "bruna@freela.test" },
    logout: () => {},
    // Igual ao `useAuth` de verdade: o super-admin passa em qualquer permissão.
    isSuperAdmin: auth.superAdmin,
    hasPermission: (p: string) => auth.superAdmin || auth.permissions.includes(p),
  }),
}));

import { AdminLayout } from "./admin-layout";

/** Itens do menu lateral (o mesmo `nav` serve o desktop e a gaveta do celular). */
function menuLinks(): string[] {
  const navs = screen.getAllByRole("navigation");
  return navs.flatMap((nav) =>
    within(nav)
      .queryAllByRole("link")
      .map((a) => a.textContent ?? ""),
  );
}

// Explícito: com um processo só (singleFork), o cleanup automático vale só no primeiro arquivo.
afterEach(cleanup);

describe("menu do painel: Fila do suporte (fluxo v2, fatia C2)", () => {
  beforeEach(() => {
    auth.permissions = [];
    auth.superAdmin = false;
  });

  it("aparece para quem tem a permissão de Vagas, ao lado da Confirmação do dia", () => {
    auth.permissions = ["JOBS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    const link = screen.getAllByRole("link", { name: /Fila do suporte/ })[0];
    expect(link).toHaveAttribute("href", "/fila-do-suporte");
    const labels = menuLinks();
    expect(labels.indexOf("Fila do suporte")).toBe(
      labels.indexOf("Confirmação do dia") + 1,
    );
  });

  it("some para quem não tem a permissão de Vagas", () => {
    auth.permissions = ["FINANCE"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(
      screen.queryByRole("link", { name: /Fila do suporte/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Confirmação do dia/ }),
    ).not.toBeInTheDocument();
  });
});

describe("menu do painel: Suspensões (fluxo v2, fatia G)", () => {
  beforeEach(() => {
    auth.permissions = [];
  });

  it("aparece para quem tem a permissão de Freelancers, logo depois de Freelancers", () => {
    auth.permissions = ["FREELANCERS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    const link = screen.getAllByRole("link", { name: /Suspensões/ })[0];
    expect(link).toHaveAttribute("href", "/suspensoes");
    const labels = menuLinks();
    expect(labels.indexOf("Suspensões")).toBe(labels.indexOf("Freelancers") + 1);
  });

  it("some para quem não tem a permissão de Freelancers", () => {
    auth.permissions = ["JOBS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(screen.queryByRole("link", { name: /Suspensões/ })).not.toBeInTheDocument();
  });
});

describe("menu do painel: Ocorrências (D5, fatia C2)", () => {
  beforeEach(() => {
    auth.permissions = [];
  });

  it("aparece com a permissão de Freelancers, logo depois de Suspensões", () => {
    auth.permissions = ["FREELANCERS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    const link = screen.getAllByRole("link", { name: /Ocorrências/ })[0];
    expect(link).toHaveAttribute("href", "/ocorrencias");
    const labels = menuLinks();
    expect(labels.indexOf("Ocorrências")).toBe(labels.indexOf("Suspensões") + 1);
  });

  it("some sem a permissão de Freelancers", () => {
    auth.permissions = ["JOBS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(screen.queryByRole("link", { name: /Ocorrências/ })).not.toBeInTheDocument();
  });
});

describe("menu do painel: Onboarding (aula obrigatória)", () => {
  beforeEach(() => {
    auth.permissions = [];
  });

  it("aparece para quem tem ORIENTATION, logo depois de Suspensões e Ocorrências", () => {
    auth.permissions = ["ORIENTATION", "FREELANCERS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    const link = screen.getAllByRole("link", { name: /Orientação de uso/ })[0];
    expect(link).toHaveAttribute("href", "/onboarding");
    const labels = menuLinks();
    // D5, fatia C2 (18/11): "Ocorrências" entrou entre Suspensões e Onboarding.
    expect(labels.indexOf("Orientação de uso")).toBe(labels.indexOf("Ocorrências") + 1);
  });

  it("some sem a permissão ORIENTATION", () => {
    auth.permissions = ["FREELANCERS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(screen.queryByRole("link", { name: /Orientação de uso/ })).not.toBeInTheDocument();
  });
});

describe("menu do painel: Mapa (chave MAP_ADMIN_ENABLED)", () => {
  beforeEach(() => {
    auth.permissions = ["JOBS"];
    auth.mapEnabled = false;
  });

  it("com a chave desligada o item Mapa fica escondido, mesmo para quem tem Vagas", () => {
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(screen.queryByRole("link", { name: /^Mapa$/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Fila do suporte/ }).length).toBeGreaterThan(0);
  });

  it("com a chave ligada o Mapa aparece para quem tem Vagas e some para quem não tem", () => {
    auth.mapEnabled = true;
    const { unmount } = render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(screen.getAllByRole("link", { name: /^Mapa$/ })[0]).toHaveAttribute("href", "/mapa");
    unmount();
    auth.permissions = ["FINANCE"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(screen.queryByRole("link", { name: /^Mapa$/ })).not.toBeInTheDocument();
  });
});

describe("menu do painel: Freela em Casa fora do menu (reunião de 30/11)", () => {
  beforeEach(() => {
    auth.permissions = [];
    auth.superAdmin = false;
    auth.mapEnabled = false;
  });

  it("nem o super-admin vê \"Contratantes — Casa\" e \"Vagas — Casa\"; Vagas Empresa e os itens mistos ficam", () => {
    auth.superAdmin = true;
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    const labels = menuLinks();
    expect(labels).not.toContain("Contratantes — Casa");
    expect(labels).not.toContain("Vagas — Casa");
    expect(screen.queryByRole("link", { name: /Casa/ })).not.toBeInTheDocument();
    // Os itens mistos (Empresa + Casa) e os da Empresa continuam.
    expect(labels).toContain("Vagas Empresa");
    expect(labels).toContain("Avaliações");
    expect(labels).toContain("Catálogo");
    expect(labels).toContain("Engajamento");
  });

  it("quem tem a chave CASA_VACANCIES também não vê \"Vagas — Casa\" no menu", () => {
    auth.permissions = ["CASA_VACANCIES", "JOBS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    const labels = menuLinks();
    expect(labels).not.toContain("Vagas — Casa");
    expect(labels).not.toContain("Contratantes — Casa");
    expect(labels).toContain("Vagas Empresa");
  });
});

describe("menu do painel: Endereços a conferir (lote 01/12, item 7)", () => {
  beforeEach(() => {
    auth.permissions = [];
    auth.superAdmin = false;
    auth.mapEnabled = true;
    auth.addressReviewEnabled = false;
    auth.addressReviewAskedWith = [];
  });

  it("chave da API desligada: o item não aparece, nem para quem tem Empresas", () => {
    auth.permissions = ["COMPANIES", "JOBS"];
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(screen.queryByRole("link", { name: /Endereços a conferir/ })).not.toBeInTheDocument();
    // Quem tem Empresas pergunta à API se está ligado.
    expect(auth.addressReviewAskedWith).toContain(true);
  });

  it("ligada: aparece para quem tem Empresas, logo depois do Mapa (bloco da Operação)", () => {
    auth.permissions = ["COMPANIES", "JOBS"];
    auth.addressReviewEnabled = true;
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    const link = screen.getAllByRole("link", { name: /Endereços a conferir/ })[0];
    expect(link).toHaveAttribute("href", "/enderecos-a-conferir");
    const labels = menuLinks();
    expect(labels.indexOf("Endereços a conferir")).toBe(labels.indexOf("Mapa") + 1);
  });

  it("ligada, mas sem a permissão de Empresas: não aparece e nem pergunta à API", () => {
    auth.permissions = ["JOBS"];
    auth.addressReviewEnabled = true;
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(screen.queryByRole("link", { name: /Endereços a conferir/ })).not.toBeInTheDocument();
    expect(auth.addressReviewAskedWith.every((v) => v === false)).toBe(true);
  });
});

describe("rolagem: a página nunca rola junto com o conteúdo (07/12)", () => {
  it("o esqueleto e a área que rola são o ponto de referência dos elementos posicionados", () => {
    // Sem `relative`, um elemento `absolute` do conteúdo (ex.: texto só para leitor de tela)
    // tomava a página inteira como referência e a esticava: ao rolar até o fim, a página toda
    // descia e sobrava o pé da tela com um vazio embaixo (print do Denner no dashboard).
    const { container } = render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(container.firstElementChild).toHaveClass("relative", "h-screen", "overflow-hidden");
    expect(container.querySelector("main")).toHaveClass("relative", "overflow-y-auto");
    // Sem isto o texto escondido dos números sobra para fora do menu, e "Ir para a decisão" empurra
    // a moldura inteira para cima, sem jeito de voltar.
    expect(container.querySelector("nav")).toHaveClass("relative", "overflow-y-auto");
  });
});
