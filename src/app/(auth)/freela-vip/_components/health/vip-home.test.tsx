import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sampleGroup, sampleOverview } from "@/modules/admin/infrastructure/vip-health.fixtures";

const h = vi.hoisted(() => ({
  role: { canAdmin: true, canApprove: false, canReadPanels: true } as Record<string, boolean>,
  overview: {} as Record<string, unknown>,
  refetch: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: vi.fn() }) }));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({ useVipRole: () => h.role }));
vi.mock("@/modules/admin/application/use-vip-health", () => ({
  useVipOverview: () => ({ isLoading: false, isError: false, isFetching: false, refetch: h.refetch, ...h.overview }),
  useVipHealthMutations: () => ({ readGroup: { mutate: vi.fn(), isPending: false } }),
}));
vi.mock("@/modules/admin/application/use-vip-groups", () => ({
  useVipGroups: () => ({ data: [], isLoading: false }),
  useVipGroupMutations: () => ({ ensure: { mutate: vi.fn(), isPending: false }, applyDetails: { mutate: vi.fn(), isPending: false } }),
}));
vi.mock("../legacy/vip-groups-screen", () => ({ VipGroupsScreen: () => <p>tela de hoje</p> }));
vi.mock("../../../grupos-whatsapp/_components/create-vip-group-dialog", () => ({ CreateVipGroupDialog: () => <p>diálogo novo grupo</p> }));

import { VipHome } from "./vip-home";

const g = (id: string, name: string, code: string) => sampleGroup({ groupId: id, contractorUserId: id, groupName: name, nextAction: { code, label: `acao ${code}`, also: [] } });
const ok = (overview: ReturnType<typeof sampleOverview>) => ({ data: { available: true, overview } });

describe("Freela VIP: tela inicial", () => {
  beforeEach(() => {
    h.role = { canAdmin: true, canApprove: false, canReadPanels: true };
    h.refetch.mockReset();
    h.push.mockReset();
  });

  it("fallback: sem a rota nova (404) mostra a tela de hoje e mantém o acesso ao Avançado", () => {
    h.overview = { data: { available: false, reason: "not-found" } };
    render(<VipHome />);
    expect(screen.getByText("tela de hoje")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ciclos de seleção" })).toHaveAttribute("href", "/freela-vip/avancado");
  });

  it("erro de verdade (5xx) mostra 'Tentar de novo', não a tela de hoje", () => {
    h.overview = { isError: true, data: undefined };
    render(<VipHome />);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(h.refetch).toHaveBeenCalled();
    expect(screen.queryByText("tela de hoje")).not.toBeInTheDocument();
  });

  it("cartões na ordem ✗ Parado, ! Precisa de ação, ✓ Em dia, cada um com o selo certo", () => {
    h.overview = ok(sampleOverview({ groups: [g("a", "Grupo Em Dia", "UP_TO_DATE"), g("b", "Grupo Chamar", "CALL_NEAREST"), g("c", "Grupo Bot Fora", "BOT_OUT")] }));
    render(<VipHome />);
    fireEvent.click(screen.getByRole("button", { name: /^Todos/ }));
    const names = screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"));
    expect(names).toEqual(["Grupo Bot Fora", "Grupo Chamar", "Grupo Em Dia"]);
    const [parado, acao, emDia] = screen.getAllByRole("article");
    expect(within(parado).getByText("Parado")).toBeInTheDocument();
    expect(within(acao).getByText("Precisa de ação")).toBeInTheDocument();
    expect(within(emDia).getByText("Em dia")).toBeInTheDocument();
    expect(screen.getByText("3 grupos · 1 parado · 1 precisa de ação · 1 em dia")).toBeInTheDocument();
  });

  it("o filtro padrão esconde quem está em dia; 'Todos' mostra", () => {
    h.overview = ok(sampleOverview({ groups: [g("a", "Grupo Em Dia", "UP_TO_DATE"), g("b", "Grupo Chamar", "CALL_NEAREST")] }));
    render(<VipHome />);
    expect(screen.queryByLabelText("Grupo Em Dia")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Todos/ }));
    expect(screen.getByLabelText("Grupo Em Dia")).toBeInTheDocument();
  });

  it("WhatsApp fora: faixa vermelha, e TODOS os cartões viram 'Reconectar' (uma correção para todos)", () => {
    const base = sampleOverview({ groups: [g("a", "G1", "CALL_NEAREST"), g("b", "G2", "SYNC_GROUP")] });
    h.overview = ok({ ...base, whatsapp: { ...base.whatsapp, connected: false } });
    render(<VipHome />);
    expect(screen.getByRole("alert")).toHaveTextContent("WhatsApp principal está desconectado");
    expect(screen.getAllByRole("button", { name: "Reconectar o WhatsApp (QR)" }).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText("Parado")).toHaveLength(2);
  });

  it("'não deu para conferir' (null) é faixa amarela com 'Conferir de novo', não 'desconectado'", () => {
    const base = sampleOverview();
    h.overview = ok({ ...base, whatsapp: { ...base.whatsapp, connected: null } });
    render(<VipHome />);
    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Não deu para conferir");
    expect(banner).not.toHaveTextContent("desconectado");
    expect(screen.queryByRole("button", { name: /Reconectar/ })).not.toBeInTheDocument();
    fireEvent.click(within(banner).getByRole("button", { name: "Conferir de novo" }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it("loja Premium sem grupo vira cartão 'Criar grupo'; sem nenhuma loja, estado vazio", () => {
    h.overview = ok(sampleOverview({ groups: [], premiumStoresWithoutGroup: [{ contractorUserId: "s1", storeName: "Loja Nova" }] }));
    const { unmount } = render(<VipHome />);
    expect(screen.getByLabelText("Loja Nova sem grupo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Criar grupo" })).toBeInTheDocument();
    unmount();
    h.overview = ok(sampleOverview({ groups: [], premiumStoresWithoutGroup: [] }));
    render(<VipHome />);
    expect(screen.getByText("Nenhuma loja no plano Premium ainda.")).toBeInTheDocument();
  });

  it("com o envio desligado, o botão do cartão é 'Ver os mais próximos' e leva à seção Chamar", () => {
    h.overview = ok(sampleOverview({ autoCallEnabled: false }));
    render(<VipHome />);
    fireEvent.click(screen.getByRole("button", { name: "Ver os mais próximos" }));
    expect(h.push).toHaveBeenCalledWith("/freela-vip/grupos/u1?secao=chamar");
  });

  it("só leitura: nenhum botão de ação (só o link para abrir o grupo)", () => {
    h.role = { canAdmin: false, canApprove: false, canReadPanels: true };
    h.overview = ok(sampleOverview());
    render(<VipHome />);
    expect(screen.queryByRole("button", { name: /mais próximos/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Novo grupo/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir o grupo" })).toBeInTheDocument();
  });

  it("celular: uma coluna, alvos de toque de 44 px e cada número com o botão '?' que explica", () => {
    h.overview = ok(sampleOverview());
    render(<VipHome />);
    const btn = screen.getByRole("button", { name: "Ver os mais próximos" });
    expect(btn.className).toContain("h-11");
    expect(screen.getByRole("article").querySelector(".grid")?.className).toContain("grid-cols-1");
    const help = screen.getByRole("button", { name: "Como contamos: Vagas com VIP" });
    expect(help.className).toContain("h-11");
    expect(help).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(help);
    expect(help).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("note")).toHaveTextContent("vagas com um membro VIP que iniciou o serviço");
    expect(screen.getByRole("note")).toHaveTextContent("Fonte: vagas e presenças das lojas do grupo");
  });
});
