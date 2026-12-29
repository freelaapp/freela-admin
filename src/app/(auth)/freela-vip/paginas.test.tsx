import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ board: vi.fn(), cards: vi.fn(), vips: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/modules/admin/infrastructure/freela-vip-api", async (orig) => ({
  ...(await orig<object>()),
  getVipKanban: h.board,
  getVipKanbanCards: h.cards,
  getActiveVipsPage: h.vips,
}));
vi.mock("@/modules/admin/application/use-freela-vip", async (orig) => ({
  ...(await orig<object>()),
  useVipRole: () => ({ canAdmin: true, readOnly: false }),
}));
vi.mock("./_components/vip-guard", () => ({ VipGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("./_components/rede-select", () => ({
  RedeSelect: ({ onChange }: { onChange: (v: string) => void }) => <button onClick={() => onChange("r1")}>Escolher rede</button>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { FunnelBoard } from "./_components/funnel-board";
import VipsPage from "./vips/page";

const card = (id: string, name: string) => ({
  id, status: "INVITED", providerGlobalId: "g", source: "BASE", displayName: name, city: "Osasco", role: "cumim",
  totalScore: null, alertsCount: 0, createdAt: "2026-12-01T12:00:00.000Z",
});
const vip = (id: string, name: string) => ({
  id, status: "VIP_ACTIVE", displayName: name, city: null, mainRole: null, cycleName: "Ciclo 1", decidedAt: null,
});
const wrap = (node: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

describe("Freela VIP em páginas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.board.mockResolvedValue({
      columns: [{ stage: "INVITED", title: "Convidados", count: 87, cards: [card("a", "Ana")], nextCursor: "c1" }],
      totalActive: 87, rejectedCount: 0, withdrewCount: 0,
    });
    h.cards.mockResolvedValue({ data: [card("b", "Bia")], page: { limit: 50, nextCursor: null } });
    h.vips.mockImplementation(async (_rede: string, cursor?: string) =>
      cursor
        ? { data: [vip("v2", "Vip Dois")], page: { limit: 50, nextCursor: null }, total: null }
        : { data: [vip("v1", "Vip Um")], page: { limit: 50, nextCursor: "n1" }, total: { value: 2, approx: false } },
    );
  });
  afterEach(cleanup);

  it("funil: pede 50 por coluna, mostra o total e traz mais", async () => {
    wrap(<FunnelBoard cycleId="c" />);
    await screen.findByText("Ana");
    expect(h.board).toHaveBeenCalledWith("c", 50);
    expect(screen.getAllByText("87").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText("Bia")).toBeInTheDocument();
    expect(h.cards).toHaveBeenCalledWith("c", "INVITED", "c1");
  });

  it("VIPs da rede: primeira página com o total, depois 'Carregar mais'", async () => {
    wrap(<VipsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Escolher rede" }));
    expect((await screen.findAllByText("Vip Um")).length).toBeGreaterThan(0);
    expect(screen.getByText("1 de 2 VIPs desta rede (ativos e suspensos)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect((await screen.findAllByText("Vip Dois")).length).toBeGreaterThan(0);
    expect(h.vips).toHaveBeenLastCalledWith("r1", "n1");
  });
});
