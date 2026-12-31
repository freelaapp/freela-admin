import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const hasPermission = vi.fn<(p: string) => boolean>(() => true);
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ hasPermission }) }));
const getWindow = vi.fn();
const release = vi.fn();
vi.mock("@/modules/admin/infrastructure/vip-priority-api", () => ({
  getVacancyVipWindow: (...a: unknown[]) => getWindow(...a),
  releaseVacancyVipWindow: (...a: unknown[]) => release(...a),
  getVipPriorityConfig: vi.fn(),
  putVipPriorityConfig: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { VacancyVipWindow } from "./vacancy-vip-window";

const wrap = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>
);
const open = {
  enabled: true, status: "OPEN", vipOnly: true, vipUntil: "2026-12-01T15:30:00.000Z",
  releasedAt: null, releaseReason: null, releasedByName: null, canRelease: true,
};

describe("VacancyVipWindow", () => {
  // Data fixa: sem isto o teste vence quando o dia do exemplo passa.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T15:00:00.000Z"));
    vi.clearAllMocks();
    hasPermission.mockReturnValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("vaga em janela: mostra o prazo e o botão; confirmar chama a API uma vez", async () => {
    getWindow.mockResolvedValue(open);
    release.mockResolvedValue({ ok: true, alreadyReleased: false, releasedAt: "x", reason: "ADMIN" });
    render(wrap(<VacancyVipWindow vacancyId="v1" />));
    expect(await screen.findByText(/Só no grupo VIP até/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Liberar para todos agora" }));
    expect(screen.getByText(/Não dá para voltar a vaga para o grupo VIP/)).toBeTruthy();
    expect(release).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Liberar agora" }));
    await waitFor(() => expect(release).toHaveBeenCalledWith("v1"));
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("sem permissão de vagas ou VIP: vê o prazo, sem botão", async () => {
    hasPermission.mockReturnValue(false);
    getWindow.mockResolvedValue(open);
    render(wrap(<VacancyVipWindow vacancyId="v1" />));
    await screen.findByText(/Só no grupo VIP até/);
    expect(screen.queryByRole("button", { name: "Liberar para todos agora" })).toBeNull();
  });

  it("já liberada: mostra quem e quando, sem botão", async () => {
    getWindow.mockResolvedValue({ ...open, vipOnly: false, canRelease: false, releasedAt: "2026-12-01T15:10:00.000Z", releaseReason: "ADMIN", releasedByName: "Rebeca" });
    render(wrap(<VacancyVipWindow vacancyId="v1" />));
    expect(await screen.findByText(/por Rebeca/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Liberar para todos agora" })).toBeNull();
  });

  it("vaga fora da janela ou chave desligada: nada na tela", async () => {
    getWindow.mockResolvedValue({ ...open, enabled: false });
    const { container } = render(wrap(<VacancyVipWindow vacancyId="v1" />));
    await waitFor(() => expect(getWindow).toHaveBeenCalled());
    expect(container.querySelector("[data-testid='janela-vip-vaga']")).toBeNull();
  });
});
