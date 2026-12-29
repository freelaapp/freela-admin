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
vi.mock("../cycle-dialog", () => ({ CycleDialog: () => null }));
vi.mock("../how-it-works", () => ({ HowItWorks: () => null }));
vi.mock("@/modules/admin/application/use-contractor-options", () => ({
  useContractorNames: () => ({ labelOf: (id: string) => id }),
}));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({
  useVipRole: () => h.role,
  useVipCycles: () => {
    h.cyclesCalled();
    return { data: [], isLoading: false, isError: false, refetch: vi.fn() };
  },
  useVipCycleMutations: () => ({ update: { mutate: vi.fn() } }),
  useVipStandby: () => ({ data: h.standby }),
}));

import { CyclesScreen } from "./cycles-screen";

const role = (over: Record<string, boolean>) => ({
  canAdmin: false, canApprove: false, canBackground: false, readOnly: true, canView: true, canReadPanels: false, approveOnly: false, ...over,
});

describe("Freela VIP: entrada da área", () => {
  beforeEach(() => {
    h.replace.mockReset();
    h.cyclesCalled.mockReset();
    h.standby = undefined;
  });

  it("achado 12: com a chave do stand-by desligada, o botão Stand-by não aparece", () => {
    h.role = role({ canAdmin: true, canReadPanels: true });
    h.standby = { enabled: false };
    render(<CyclesScreen />);
    expect(screen.queryByRole("button", { name: /Stand-by/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Grupos VIP/ })).toBeInTheDocument();
  });

  it("achado 12: com a chave ligada, o botão aparece; sem resposta da fila, também não", () => {
    h.role = role({ canAdmin: true, canReadPanels: true });
    h.standby = { enabled: true };
    const { unmount } = render(<CyclesScreen />);
    expect(screen.getByRole("button", { name: /Stand-by/ })).toBeInTheDocument();
    unmount();
    h.standby = undefined;
    render(<CyclesScreen />);
    expect(screen.queryByRole("button", { name: /Stand-by/ })).not.toBeInTheDocument();
  });
});
