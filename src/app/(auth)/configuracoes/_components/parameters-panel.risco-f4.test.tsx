import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ParametersPanel } from "./parameters-panel";

/**
 * Risco trabalhista F4 (A2): o cartão de parâmetros não ganha código novo. `penalty.min_notice_hours`
 * e `records.retention_years` só aparecem quando a API os manda (`visibleInAdmin` = a chave de cada
 * um, §2.2). Padrão de `penalty.min_notice_hours` = 3 (ruling de 24/11 ~22h, contrato v3).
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
const rot = vi.hoisted(() => ({ getRotationSummary: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/rotation-api", async (orig) => ({ ...(await orig<object>()), ...rot }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/auth/application/use-auth", () => ({ useAuth: () => ({ isSuperAdmin: true }) }));

const base = { isDefault: true, inEffect: true, version: 0, updatedAt: null, updatedBy: null, help: "" };
const WORKED = {
  ...base,
  key: "ranking.worked_here_cap_pct",
  label: "Já trabalhou aqui: teto",
  unit: "%",
  value: 50,
  defaultValue: 50,
  min: 0,
  max: 100,
};
const MIN_NOTICE = {
  ...base,
  key: "penalty.min_notice_hours",
  label: "Antecedência mínima para desistir sem perder pontos",
  help: "Desistir com esta antecedência ou mais só fica registrado. Com menos, ou faltando sem avisar, tira pontos. Vale também para turnos já aceitos.",
  unit: "h",
  value: 3,
  defaultValue: 3,
  min: 1,
  max: 24,
};
const RETENTION = {
  ...base,
  key: "records.retention_years",
  label: "Guardar os registros das contratações por",
  help: "Contados do último serviço entre o freelancer e a empresa, ou da data do registro quando não houve serviço. Documentos de pagamento e impostos: no mínimo 6 anos depois do fim do ano do pagamento, por lei.",
  unit: "anos",
  value: 5,
  defaultValue: 5,
  min: 5,
  max: 20,
};

function renderCard(grupo: string | null = "selecao") {
  window.history.replaceState({}, "", grupo ? `/configuracoes/regras?grupo=${grupo}` : "/configuracoes/regras");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ParametersPanel />
    </QueryClientProvider>,
  );
}

describe("ParametersPanel: parâmetros da F4 (A2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
    api.getParameterChanges.mockResolvedValue([]);
    rot.getRotationSummary.mockResolvedValue({ mode: "OFF", shadowSince: null, params: null, warnAt: null, sentence: null });
  });

  it("sem as chaves (a API não manda os dois): nenhum dos dois aparece", async () => {
    api.getPlatformParameters.mockResolvedValue([WORKED]);
    renderCard();
    expect(await screen.findByText("Já trabalhou aqui: teto")).toBeInTheDocument();
    expect(screen.queryByText("Antecedência mínima para desistir sem perder pontos")).not.toBeInTheDocument();
    expect(screen.queryByText("Guardar os registros das contratações por")).not.toBeInTheDocument();
  });

  it("com as chaves (a API manda os dois): os dois aparecem, sem código novo no cartão", async () => {
    api.getPlatformParameters.mockResolvedValue([WORKED, MIN_NOTICE, RETENTION]);
    renderCard("cancelamento");
    expect(await screen.findByText("Antecedência mínima para desistir sem perder pontos")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Privacidade e registros/ }));
    expect(screen.getByText("Guardar os registros das contratações por")).toBeInTheDocument();
  });
});
