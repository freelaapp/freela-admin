import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ParametersPanel } from "./parameters-panel";

/**
 * Dias sem taxa para empresa nova (API `fee_waiver.new_store_days`, 02/12/2026). O cartão é o
 * mesmo de todos os parâmetros: aqui só a apresentação deste (grupo, "dias", 0 = desligado, textos
 * de a partir de quando vale).
 */
const api = vi.hoisted(() => ({
  getPlatformParameters: vi.fn(),
  updatePlatformParameter: vi.fn(),
  getParameterChanges: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/platform-parameters-api", async (orig) => ({
  ...(await orig<object>()),
  ...api,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const auth = vi.hoisted(() => ({ isSuperAdmin: true }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => auth }));

const HELP =
  "0 = desligado. Com um número maior, toda empresa que se cadastrar pelo site ou pelo app fica sem a taxa " +
  "de serviço por esse número de dias, contando o dia do cadastro (7 = uma semana), nas vagas com turno até o " +
  "último dia.";

const NEW_STORE = {
  key: "fee_waiver.new_store_days",
  label: "Dias sem taxa para empresa nova",
  help: HELP,
  unit: "dias",
  value: 0,
  defaultValue: 0,
  min: 0,
  max: 31,
  isDefault: true,
  inEffect: true,
  version: 0,
  updatedAt: null,
  updatedBy: null,
};

function renderCard(grupo: string | null = "taxa") {
  window.history.replaceState({}, "", grupo ? `/configuracoes/regras?grupo=${grupo}` : "/configuracoes/regras");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ParametersPanel />
    </QueryClientProvider>,
  );
}

async function section() {
  return within(await screen.findByRole("region", { name: "Dias sem taxa para empresa nova" }));
}

describe("ParametersPanel: dias sem taxa para empresa nova", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
    auth.isSuperAdmin = true;
    api.getParameterChanges.mockResolvedValue([]);
  });

  it("desligado (0): grupo Semana sem taxa, 0 dias, selo Desligado, ajuda e padrão Desligado", async () => {
    api.getPlatformParameters.mockResolvedValue([NEW_STORE]);
    renderCard();
    const card = await section();
    expect(screen.getByRole("button", { name: /Taxa e bônus/ })).toHaveAttribute("aria-expanded", "true");
    expect(card.getByText("0 dias")).toBeInTheDocument();
    const pill = card.getByText("Desligado");
    expect(pill.className).toContain("bg-[#f7f7f7]");
    expect(card.queryByText("Em vigor")).not.toBeInTheDocument();
    // A ajuda da regra fica atrás de "Como funciona".
    expect(card.queryByText(HELP)).not.toBeInTheDocument();
    fireEvent.click(card.getByRole("button", { name: "Como funciona" }));
    expect(card.getByText(HELP)).toBeInTheDocument();
    expect(card.getByText(/Padrão: Desligado · Faixa: 0 a 31/)).toBeInTheDocument();
  });

  it("ligado (7): 7 dias, Em vigor em verde", async () => {
    api.getPlatformParameters.mockResolvedValue([{ ...NEW_STORE, value: 7, isDefault: false, version: 1 }]);
    renderCard();
    const card = await section();
    expect(card.getByText("7 dias")).toBeInTheDocument();
    expect(card.getByText("Em vigor").className).toContain("bg-green-50");
  });

  it("ligar: dica 0 = desligado, unidade dias, a partir de quando vale, Salvar 7 dias e o aviso dos próximos cadastros", async () => {
    api.getPlatformParameters.mockResolvedValue([NEW_STORE]);
    api.updatePlatformParameter.mockResolvedValue({ ...NEW_STORE, value: 7, version: 1, isDefault: false });
    renderCard();
    fireEvent.click((await section()).getByRole("button", { name: /Alterar/ }));

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Hoje: Desligado")).toBeInTheDocument();
    expect(dialog.getByText("Entre 0 e 31. 0 = desligado.")).toBeInTheDocument();
    expect(dialog.getByText("dias")).toBeInTheDocument();
    expect(
      dialog.getByText(
        "Vale para as empresas que se cadastrarem daqui em diante (leva até 1 minuto). Quem já se cadastrou " +
          "não muda: para dar a semana a uma loja que já existe, use Redes > Dar semana sem taxa.",
      ),
    ).toBeInTheDocument();
    expect(dialog.queryByText(/vagas já abertas/)).not.toBeInTheDocument();

    fireEvent.change(dialog.getByLabelText("Novo valor"), { target: { value: "7" } });
    fireEvent.change(dialog.getByLabelText(/Motivo/), { target: { value: "Pedido do Denner" } });
    fireEvent.click(dialog.getByRole("button", { name: "Salvar 7 dias" }));

    await waitFor(() =>
      expect(api.updatePlatformParameter).toHaveBeenCalledWith("fee_waiver.new_store_days", {
        value: 7,
        reason: "Pedido do Denner",
        expectedVersion: 0,
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Dias sem taxa para empresa nova salvo: 7 dias. Vale para as próximas empresas que se cadastrarem.",
      ),
    );
  });

  it("desligar (de 7 para 0): Salvar e desligar e o aviso de que os próximos pagam a taxa", async () => {
    api.getPlatformParameters.mockResolvedValue([{ ...NEW_STORE, value: 7, isDefault: false, version: 1 }]);
    api.updatePlatformParameter.mockResolvedValue({ ...NEW_STORE, value: 0, version: 2 });
    renderCard();
    fireEvent.click((await section()).getByRole("button", { name: /Alterar/ }));

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Hoje: 7 dias")).toBeInTheDocument();
    fireEvent.change(dialog.getByLabelText("Novo valor"), { target: { value: "0" } });
    fireEvent.change(dialog.getByLabelText(/Motivo/), { target: { value: "Fim da campanha" } });
    fireEvent.click(dialog.getByRole("button", { name: "Salvar e desligar" }));

    await waitFor(() =>
      expect(api.updatePlatformParameter).toHaveBeenCalledWith("fee_waiver.new_store_days", {
        value: 0,
        reason: "Fim da campanha",
        expectedVersion: 1,
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Dias sem taxa para empresa nova: desligado. As próximas empresas que se cadastrarem pagam a taxa normal.",
      ),
    );
  });

  it("histórico: Desligado → 7 dias", async () => {
    api.getPlatformParameters.mockResolvedValue([{ ...NEW_STORE, value: 7, isDefault: false, version: 1 }]);
    api.getParameterChanges.mockResolvedValue([
      {
        oldValue: null,
        newValue: 7,
        defaultValue: 0,
        reason: "Pedido do Denner",
        admin: "Ana",
        createdAt: "2026-12-02T17:05:00.000Z",
      },
    ]);
    renderCard();
    fireEvent.click((await section()).getByRole("button", { name: /Histórico/ }));
    expect(
      await screen.findByText('02/12/2026, 14:05 · Ana · Desligado → 7 dias · "Pedido do Denner"'),
    ).toBeInTheDocument();
  });

  it("junto com os outros: o teto continua no grupo dele e com o texto das vagas", async () => {
    api.getPlatformParameters.mockResolvedValue([
      {
        ...NEW_STORE,
        key: "ranking.worked_here_cap_pct",
        label: "Já trabalhou aqui: teto",
        help: "",
        unit: "%",
        value: 50,
        defaultValue: 50,
        max: 100,
      },
      NEW_STORE,
    ]);
    renderCard("selecao");
    const cap = within(await screen.findByRole("region", { name: "Já trabalhou aqui: teto" }));
    expect(screen.getByRole("button", { name: /Seleção e pré-seleção/ })).toBeInTheDocument();
    expect(cap.getByText("Em vigor")).toBeInTheDocument();
    // Um grupo aberto por vez: o do teto fecha quando se abre o da taxa.
    fireEvent.click(screen.getByRole("button", { name: /Taxa e bônus/ }));
    expect((await section()).getByText("0 dias")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Já trabalhou aqui: teto" })).not.toBeInTheDocument();
  });
});
