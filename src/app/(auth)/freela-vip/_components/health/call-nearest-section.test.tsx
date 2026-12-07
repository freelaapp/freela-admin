import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sampleGroup } from "@/modules/admin/infrastructure/vip-health.fixtures";

const h = vi.hoisted(() => ({ preview: {} as Record<string, unknown>, call: vi.fn() }));

vi.mock("@/modules/admin/application/use-vip-health", () => ({
  useVipCallPreview: () => ({ isLoading: false, isError: false, refetch: vi.fn(), ...h.preview }),
  useVipHealthMutations: () => ({ call: { mutate: h.call, isPending: false } }),
}));

import { CallNearestSection } from "./call-nearest-section";

const cand = (id: string, name: string) => ({ providerGlobalId: id, name, distanceKm: 1.2, nearestStoreName: "Spoleto B", rating: 4.9, completedServices: 23, roles: ["Garçom"] });
const config = { radiusKm: 10, roles: ["Garçom", "Cumim"], minRating: 4.5, minCompletedServices: 1, target: 30, dailyCap: 20 };
const summary = sampleGroup({ wave: { size: 20, dailyCap: 20, sentToday: 0 } });

const setup = (over: Partial<Parameters<typeof CallNearestSection>[0]> = {}) =>
  render(<CallNearestSection summary={summary} config={config} whatsappConnected={true} autoCallEnabled={true} canAdmin onChangeFilter={vi.fn()} {...over} />);

describe("Chamar os mais próximos", () => {
  beforeEach(() => {
    h.call.mockReset();
    h.preview = { data: { size: 20, candidates: [cand("p1", "Ana Souza"), cand("p2", "Bruno Lima"), cand("p3", "Carla Dias")] } };
  });

  it("envio desligado: só a prévia, sem checkbox nem botão de enviar, e nada é postado", () => {
    setup({ autoCallEnabled: false });
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("só a prévia: nada é enviado");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Enviar/ })).not.toBeInTheDocument();
    expect(h.call).not.toHaveBeenCalled();
  });

  it("envio ligado: desmarcar 1 -> confirmação diz 2 -> envia exatamente os 2 ids -> resultado anunciado", () => {
    h.call.mockImplementation((_ids, opts) => opts.onSuccess({ invited: 2, skipped: [] }));
    setup();
    fireEvent.click(screen.getByRole("checkbox", { name: "Convidar Bruno Lima" }));
    expect(screen.getByText("2 de 3 marcados")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviar 2 convites" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Enviar convite para 2 pessoas?")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("hoje ainda cabem 18 convites");
    fireEvent.click(within(dialog).getByRole("button", { name: "Enviar 2 convites" }));
    expect(h.call).toHaveBeenCalledTimes(1);
    expect(h.call.mock.calls[0][0]).toEqual(["p1", "p3"]);
    expect(screen.getByRole("status")).toHaveTextContent("2 convites saíram");
  });

  it("WhatsApp fora: envio desligado com o motivo visível; null NÃO bloqueia", () => {
    const { unmount } = setup({ whatsappConnected: false });
    expect(screen.getByRole("button", { name: "Enviar 3 convites" })).toBeDisabled();
    expect(screen.getByText(/que está desconectado/)).toBeInTheDocument();
    unmount();
    setup({ whatsappConnected: null });
    expect(screen.getByRole("button", { name: "Enviar 3 convites" })).toBeEnabled();
  });

  it("desmarcar todo mundo desliga o envio (lista vazia significaria 'a leva inteira' na API)", () => {
    setup();
    for (const n of ["Ana Souza", "Bruno Lima", "Carla Dias"]) fireEvent.click(screen.getByRole("checkbox", { name: `Convidar ${n}` }));
    expect(screen.getByRole("button", { name: "Enviar 0 convites" })).toBeDisabled();
    expect(h.call).not.toHaveBeenCalled();
  });

  it("erro 409 ZAPI_DISCONNECTED vira mensagem clara e fecha a confirmação", () => {
    h.call.mockImplementation((_ids, opts) => opts.onError({ isAxiosError: true, response: { status: 409, data: { error: { code: "ZAPI_DISCONNECTED" } } } }));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Enviar 3 convites" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Enviar 3 convites" }));
    expect(screen.getByRole("alert")).toHaveTextContent("WhatsApp principal está desconectado");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sem candidatos: texto e botão 'Mudar o filtro'", () => {
    h.preview = { data: { size: 0, candidates: [] } };
    const onChangeFilter = vi.fn();
    setup({ onChangeFilter });
    expect(screen.getByText(/Ninguém passa no filtro agora/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Mudar o filtro" })[0]);
    expect(onChangeFilter).toHaveBeenCalled();
  });

  it("só leitura: vê a prévia, sem checkbox nem botões", () => {
    setup({ canAdmin: false });
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
