import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  role: {} as Record<string, boolean>,
  standby: undefined as { enabled: boolean } | undefined,
  replace: vi.fn(),
  cyclesCalled: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: h.replace }) }));
vi.mock("./_components/vip-guard", () => ({ VipGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("./_components/cycle-dialog", () => ({ CycleDialog: () => null }));
vi.mock("./_components/how-it-works", () => ({ HowItWorks: () => null }));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({
  useVipRole: () => h.role,
  useVipCycles: () => {
    h.cyclesCalled();
    return { data: [], isLoading: false, isError: false, refetch: vi.fn() };
  },
  useVipContractors: () => ({ data: [] }),
  useVipCycleMutations: () => ({ update: { mutate: vi.fn() } }),
  useVipStandby: () => ({ data: h.standby }),
}));

import FreelaVipPage from "./page";

const role = (over: Record<string, boolean>) => ({
  canAdmin: false, canApprove: false, canBackground: false, readOnly: true, canView: true, canReadPanels: false, approveOnly: false, ...over,
});

describe("Freela VIP: entrada da área", () => {
  beforeEach(() => {
    h.replace.mockReset();
    h.cyclesCalled.mockReset();
    h.standby = undefined;
  });

  it("achado 7: quem só aprova stand-by vai direto para a fila e não consulta ciclos (403)", () => {
    h.role = role({ canApprove: true, approveOnly: true });
    render(<FreelaVipPage />);
    expect(h.replace).toHaveBeenCalledWith("/freela-vip/standby");
    expect(h.cyclesCalled).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /VIPs ativos/ })).not.toBeInTheDocument();
  });

  it("achado 12: com a chave do stand-by desligada, o botão Stand-by não aparece", () => {
    h.role = role({ canAdmin: true, canReadPanels: true });
    h.standby = { enabled: false };
    render(<FreelaVipPage />);
    expect(screen.queryByRole("button", { name: /Stand-by/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Grupos VIP/ })).toBeInTheDocument();
  });

  it("achado 12: com a chave ligada, o botão aparece; sem resposta da fila, também não", () => {
    h.role = role({ canAdmin: true, canReadPanels: true });
    h.standby = { enabled: true };
    const { unmount } = render(<FreelaVipPage />);
    expect(screen.getByRole("button", { name: /Stand-by/ })).toBeInTheDocument();
    unmount();
    h.standby = undefined;
    render(<FreelaVipPage />);
    expect(screen.queryByRole("button", { name: /Stand-by/ })).not.toBeInTheDocument();
  });
});
