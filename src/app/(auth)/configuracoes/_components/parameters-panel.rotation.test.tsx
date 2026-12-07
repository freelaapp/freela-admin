import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ParametersPanel } from "./parameters-panel";

const api = vi.hoisted(() => ({
  getPlatformParameters: vi.fn(),
  updatePlatformParameter: vi.fn(),
  getParameterChanges: vi.fn(),
}));
vi.mock("@/modules/admin/infrastructure/platform-parameters-api", async (orig) => ({
  ...(await orig<object>()),
  ...api,
}));
const rot = vi.hoisted(() => ({ getRotationSummary: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/rotation-api", async (orig) => ({ ...(await orig<object>()), ...rot }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: true }) }));

const base = {
  isDefault: true,
  inEffect: true,
  version: 0,
  updatedAt: null,
  updatedBy: null,
  help: "",
};
const WORKED = { ...base, key: "ranking.worked_here_cap_pct", label: "Já trabalhou aqui: teto", unit: "%", value: 50, defaultValue: 50, min: 0, max: 100 };
const ROTATION = [
  { ...base, key: "rotation.short_limit", label: "Turnos na janela curta", unit: "turnos", value: 3, defaultValue: 3, min: 1, max: 14 },
  { ...base, key: "rotation.short_window_days", label: "Janela curta", unit: "dias", value: 7, defaultValue: 7, min: 1, max: 14 },
  { ...base, key: "rotation.long_limit", label: "Turnos na janela longa", unit: "turnos", value: 15, defaultValue: 15, min: 1, max: 62 },
  { ...base, key: "rotation.long_window_days", label: "Janela longa", unit: "dias", value: 30, defaultValue: 30, min: 15, max: 90 },
  { ...base, key: "rotation.warn_pct", label: "Aviso à empresa a partir de", unit: "%", value: 75, defaultValue: 75, min: 50, max: 100 },
];

function renderCard(grupo: string | null = "rodizio") {
  window.history.replaceState({}, "", grupo ? `/configuracoes/regras?grupo=${grupo}` : "/configuracoes/regras");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ParametersPanel />
    </QueryClientProvider>,
  );
}

describe("ParametersPanel: grupo do rodízio (F3, A5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
    api.getParameterChanges.mockResolvedValue([]);
  });

  it("sem as chaves rotation.* (chave desligada): o grupo não aparece e o resumo nem é pedido", async () => {
    api.getPlatformParameters.mockResolvedValue([WORKED]);
    renderCard("selecao");
    expect(await screen.findByText("Já trabalhou aqui: teto")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Rodízio: limite de turnos com a mesma empresa/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("rotation-group-header")).not.toBeInTheDocument();
    expect(screen.queryByText("Valor inicial, pendente do Dr. José")).not.toBeInTheDocument();
    expect(rot.getRotationSummary).not.toHaveBeenCalled();
  });

  it("com as chaves: grupo, situação, frase da API, selo, atalho e as 5 linhas", async () => {
    api.getPlatformParameters.mockResolvedValue([WORKED, ...ROTATION]);
    rot.getRotationSummary.mockResolvedValue({
      mode: "SHADOW",
      shadowSince: null,
      params: { shortLimit: 3, shortDays: 7, longLimit: 15, longDays: 30, warnPct: 75 },
      warnAt: { short: 3, long: 12 },
      sentence: "Hoje: no máximo 3 turnos em qualquer período de 7 dias e 15 em qualquer período de 30 dias. O aviso aparece no 12º turno em 30 dias.",
    });
    renderCard();
    expect(await screen.findByRole("button", { name: /Rodízio: limite de turnos com a mesma empresa/ })).toBeInTheDocument();
    expect(await screen.findByText("Situação: só contando, não tira ninguém de lista (teste)")).toBeInTheDocument();
    expect(screen.getByText(/O aviso aparece no 12º turno em 30 dias\./)).toBeInTheDocument();
    expect(screen.getAllByText("Valor inicial, pendente do Dr. José")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Ver relatório do rodízio" })).toHaveAttribute("href", "/rodizio");
    expect(screen.getByText("Turnos na janela longa")).toBeInTheDocument();
    expect(screen.getByText("15 turnos")).toBeInTheDocument();
  });

  it("o resumo falhar não derruba o cartão", async () => {
    api.getPlatformParameters.mockResolvedValue(ROTATION);
    rot.getRotationSummary.mockRejectedValue(new Error("boom"));
    renderCard();
    expect(await screen.findByText("Turnos na janela curta")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver relatório do rodízio" })).toBeInTheDocument();
  });

  it("o diálogo do rodízio diz 'próximas escolhas' e mostra o erro cruzado no campo", async () => {
    api.getPlatformParameters.mockResolvedValue(ROTATION);
    rot.getRotationSummary.mockResolvedValue({ mode: "ENFORCE", shadowSince: null, params: null, warnAt: null, sentence: null });
    const err = new AxiosError("fail");
    err.response = {
      status: 422,
      data: { error: { code: "PARAMETER_INVALID", message: "x", fields: { value: "O limite da janela curta não pode passar o da longa (15)." } } },
    } as AxiosError["response"];
    api.updatePlatformParameter.mockRejectedValue(err);
    renderCard();
    fireEvent.click((await screen.findAllByRole("button", { name: /Alterar/ }))[0]);
    expect(screen.getByText("Vale para as próximas escolhas. Turnos já confirmados não mudam.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Novo valor"), { target: { value: "13" } });
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "Ajuste combinado com o jurídico" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar 13/ }));
    expect(await screen.findByText("O limite da janela curta não pode passar o da longa (15).")).toBeInTheDocument();
    await waitFor(() => expect(toast.success).not.toHaveBeenCalled());
  });
});
