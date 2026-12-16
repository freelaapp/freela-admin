import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseVipDetail } from "@/modules/admin/infrastructure/vip-health-api";
import { sampleDetailBody, sampleGroup, sampleOverview } from "@/modules/admin/infrastructure/vip-health.fixtures";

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
    resend: { mutate: vi.fn(), isPending: false },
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

  it("API nova: prévia da saída em Membros, nome da pessoa no Histórico e aviso na nota mínima", () => {
    const body = {
      ...sampleDetailBody(),
      autoRemove: { enabled: true, leaving: [] },
      history: [{ at: "2026-12-15T17:10:00.000Z", action: "AUTO_REMOVE", adminEmailMasked: null, note: "Faltou a uma vaga em 14/12/2026", personName: "Ana Souza" }],
    };
    h.detail = { data: parseVipDetail(body) };
    h.search = "secao=membros";
    const { unmount } = render(<GroupRoute />);
    expect(screen.getByText("Saída automática ligada")).toBeInTheDocument();
    unmount();
    h.search = "secao=historico";
    const second = render(<GroupRoute />);
    expect(screen.getByText("Saiu pela regra de falta ou nota: Ana Souza")).toBeInTheDocument();
    second.unmount();
    h.search = "secao=config";
    render(<GroupRoute />);
    expect(screen.getByText(/média abaixo desta nota sai em até 10 minutos/)).toBeInTheDocument();
  });

  it("Membros vazio: título, aviso da divulgação e botão para os mais próximos", () => {
    h.search = "secao=membros";
    h.detail = { data: parseVipDetail({ ...sampleDetailBody(), members: [] }) };
    render(<GroupRoute />);
    expect(screen.getByText("Ninguém no VIP deste grupo ainda")).toBeInTheDocument();
    expect(screen.getByText(/ninguém fica na frente na ordem dos candidatos/)).toBeInTheDocument();
  });

  it("no celular a barra fixa do botão principal existe e tem 48 px", () => {
    render(<GroupRoute />);
    const bar = document.querySelector(".fixed.bottom-0.md\\:hidden");
    expect(bar).not.toBeNull();
    expect(bar!.querySelector("button")!.className).toContain("!h-12");
  });

  describe("grupo pausado (loja fora do Premium)", () => {
    const pausedDetail = (over: Record<string, unknown> = {}) =>
      parseVipDetail({
        ...sampleDetailBody(),
        paused: true,
        pausedSince: "2026-12-14T23:05:00.000Z",
        nextAction: { code: "PAUSED", label: "Pausado: loja fora do Premium", also: [] },
        stores: [
          { contractorUserId: "u1", name: "Loja A", city: "Campinas", premium: false },
          { contractorUserId: "u2", name: "Loja B", city: "Campinas", premium: true },
        ],
        wa: { ...sampleGroup().wa, defaultPhonesMissing: 2 },
        ...over,
      });
    const HINT = /nenhuma loja dele está no Premium/;

    it("mostra a faixa com a data de Brasília, o selo 'Pausado' e nenhum botão de ação principal", () => {
      h.detail = { data: pausedDetail() };
      render(<GroupRoute />);
      expect(screen.getAllByText("Pausado: loja fora do Premium (desde 14/12 20:05)").length).toBeGreaterThan(0);
      expect(screen.getByText("Pausado")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^(Ver os mais próximos|Chamar os mais próximos \(20\))$/ })).not.toBeInTheDocument();
    });

    it("sem data (pausedSince nulo) a faixa não inventa data", () => {
      h.detail = { data: pausedDetail({ pausedSince: null }) };
      render(<GroupRoute />);
      expect(screen.getAllByText("Pausado: loja fora do Premium").length).toBeGreaterThan(0);
      expect(screen.queryByText(/desde/)).not.toBeInTheDocument();
    });

    it("Lojas: chip 'fora do Premium' só na loja com premium === false", () => {
      h.detail = { data: pausedDetail() };
      render(<GroupRoute />);
      expect(screen.getAllByText("fora do Premium")).toHaveLength(1);
      expect(screen.getByText("Loja A").parentElement!.parentElement).toHaveTextContent("fora do Premium");
    });

    it("WhatsApp: Sincronizar e Números padrão ficam desligados com a dica; Aplicar descrição segue ligado", () => {
      h.search = "secao=whatsapp";
      h.detail = { data: pausedDetail() };
      render(<GroupRoute />);
      expect(screen.getByRole("button", { name: "Sincronizar o grupo" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Adicionar os 2 que faltam" })).toBeDisabled();
      expect(screen.getAllByText(HINT).length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByRole("button", { name: "Aplicar descrição e admins" })[0]).toBeEnabled();
    });

    it("Membros: Adicionar pessoa desligado com a dica; Tirar do VIP continua ligado", () => {
      h.search = "secao=membros";
      h.detail = { data: pausedDetail() };
      render(<GroupRoute />);
      expect(screen.getByRole("button", { name: /Adicionar pessoa/ })).toBeDisabled();
      expect(screen.getByText(HINT)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Tirar do VIP" })).toBeEnabled();
    });

    it("Chamar: com o envio ligado o botão fica desligado e explica o motivo", () => {
      h.search = "secao=chamar";
      h.overview = { data: { available: true, overview: sampleOverview({ autoCallEnabled: true }) } };
      h.detail = { data: pausedDetail() };
      render(<GroupRoute />);
      expect(screen.getByRole("button", { name: "Enviar convites" })).toBeDisabled();
      expect(screen.getAllByText(HINT).length).toBeGreaterThan(0);
    });

    it("sem pausa (API antiga), nada disso aparece e os botões ficam ligados", () => {
      h.search = "secao=whatsapp";
      render(<GroupRoute />);
      expect(screen.queryByText(/Pausado/)).not.toBeInTheDocument();
      expect(screen.queryByText("fora do Premium")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sincronizar o grupo" })).toBeEnabled();
    });
  });
});
