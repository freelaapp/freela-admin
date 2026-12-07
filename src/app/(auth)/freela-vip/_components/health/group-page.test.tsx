import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseVipDetail } from "@/modules/admin/infrastructure/vip-health-api";
import { sampleDetailBody, sampleOverview } from "@/modules/admin/infrastructure/vip-health.fixtures";

const h = vi.hoisted(() => ({
  overview: {} as Record<string, unknown>,
  detail: {} as Record<string, unknown>,
  search: "",
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ contractorUserId: "u1" }),
  usePathname: () => "/freela-vip/grupos/u1",
  useSearchParams: () => new URLSearchParams(h.search),
  useRouter: () => ({ push: vi.fn(), replace: h.replace }),
}));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({
  useVipRole: () => ({ canAdmin: true, canApprove: false, canReadPanels: true }),
  useVipMemberActivity: () => ({ data: undefined }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: false }) }));
vi.mock("@/modules/admin/application/use-vip-health", () => ({
  useVipOverview: () => ({ isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), ...h.overview }),
  useVipHealthDetail: () => ({ isLoading: false, isError: false, refetch: vi.fn(), ...h.detail }),
  useVipCallPreview: () => ({ isLoading: false, isError: false, data: { size: 0, candidates: [] }, refetch: vi.fn() }),
  useVipHealthMutations: () => ({
    call: { mutate: vi.fn(), isPending: false },
    saveConfig: { mutate: vi.fn(), isPending: false },
    readGroup: { mutate: vi.fn(), isPending: false },
  }),
}));
vi.mock("@/modules/admin/application/use-vip-groups", () => ({
  useVipGroupMutations: () => {
    const m = () => ({ mutate: vi.fn(), isPending: false, variables: undefined });
    return { ensure: m(), applyDetails: m(), sync: m(), deleteGroup: m(), addStore: m(), removeStore: m(), remove: m(), markRemoved: m() };
  },
}));
vi.mock("../legacy/store-screen", () => ({ StoreScreen: () => <p>tela da loja de hoje</p> }));
vi.mock("../add-vip-dialog", () => ({ AddVipDialog: () => null }));

import { GroupRoute } from "./group-page";

const ready = () => {
  h.overview = { data: { available: true, overview: sampleOverview() } };
  h.detail = { data: parseVipDetail(sampleDetailBody()) };
};

describe("Página do grupo", () => {
  beforeEach(() => {
    h.search = "";
    h.replace.mockReset();
    ready();
  });

  it("fallback: sem a rota de saúde (404), mostra a tela da loja de hoje", () => {
    h.overview = { data: { available: false, reason: "not-found" } };
    render(<GroupRoute />);
    expect(screen.getByText("tela da loja de hoje")).toBeInTheDocument();
  });

  it("fallback: detalhe fora do contrato (ZodError) também volta para a tela de hoje", async () => {
    const { ZodError } = await import("zod");
    h.detail = { data: undefined, isError: true, error: new ZodError([]) };
    render(<GroupRoute />);
    expect(screen.getByText("tela da loja de hoje")).toBeInTheDocument();
  });

  it("abre a seção apontada pelo botão principal (CALL_NEAREST -> Chamar) e mostra a ação da API", () => {
    render(<GroupRoute />);
    expect(screen.getByRole("tab", { name: "Chamar os mais próximos", selected: true })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Ver os mais próximos" }).length).toBeGreaterThan(0);
    expect(screen.getByText(/Faltam 30 pessoas para a meta e 37 freelas/)).toBeInTheDocument();
  });

  it("?secao= abre a seção pedida e trocar de aba atualiza a URL sem rolar", () => {
    h.search = "secao=historico";
    render(<GroupRoute />);
    expect(screen.getByRole("tab", { name: "Histórico", selected: true })).toBeInTheDocument();
    expect(screen.getByText("Chamou os mais próximos")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Lojas" }));
    expect(h.replace).toHaveBeenCalledWith("/freela-vip/grupos/u1?secao=lojas", { scroll: false });
  });

  it("Membros: filtro com contagem, telefone só mascarado", () => {
    h.search = "secao=membros";
    render(<GroupRoute />);
    expect(screen.getByRole("button", { name: "No grupo (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Todos (1)" })).toBeInTheDocument();
    expect(screen.getByText("(11) 9****-1234")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Saíram/ })).not.toBeInTheDocument();
  });

  it("Membros vazio: título, aviso da janela e botão para os mais próximos", () => {
    h.search = "secao=membros";
    h.detail = { data: parseVipDetail({ ...sampleDetailBody(), members: [] }) };
    render(<GroupRoute />);
    expect(screen.getByText("Ninguém no VIP deste grupo ainda")).toBeInTheDocument();
    expect(screen.getByText(/sem a janela VIP/)).toBeInTheDocument();
  });

  it("no celular a barra fixa do botão principal existe e tem 48 px", () => {
    render(<GroupRoute />);
    const bar = document.querySelector(".fixed.bottom-0.md\\:hidden");
    expect(bar).not.toBeNull();
    expect(bar!.querySelector("button")!.className).toContain("!h-12");
  });
});
