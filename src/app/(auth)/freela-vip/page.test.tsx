import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ role: {} as Record<string, boolean>, replace: vi.fn(), overviewCalled: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: h.replace }) }));
vi.mock("./_components/vip-guard", () => ({ VipGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/modules/admin/application/use-freela-vip", () => ({ useVipRole: () => h.role }));
vi.mock("./_components/health/vip-home", () => ({
  VipHome: () => {
    h.overviewCalled();
    return <p>home nova</p>;
  },
}));

import FreelaVipPage from "./page";

describe("Freela VIP: entrada da área", () => {
  beforeEach(() => {
    h.replace.mockReset();
    h.overviewCalled.mockReset();
  });

  it("achado 7: quem só aprova stand-by vai direto para a fila e não consulta a saúde dos grupos (403)", () => {
    h.role = { canApprove: true, approveOnly: true };
    render(<FreelaVipPage />);
    expect(h.replace).toHaveBeenCalledWith("/freela-vip/standby");
    expect(h.overviewCalled).not.toHaveBeenCalled();
    expect(screen.queryByText("home nova")).not.toBeInTheDocument();
  });

  it("quem lê os painéis vê a tela inicial nova", () => {
    h.role = { canAdmin: true, canReadPanels: true, approveOnly: false };
    render(<FreelaVipPage />);
    expect(screen.getByText("home nova")).toBeInTheDocument();
    expect(h.replace).not.toHaveBeenCalled();
  });
});
