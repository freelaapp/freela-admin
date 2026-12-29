import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/vacancy-contestations-api", () => ({
  listContestations: vi.fn(),
  getContestation: vi.fn(),
  assumeContestation: vi.fn(),
  closeContestation: vi.fn(),
}));

import * as api from "@/modules/admin/infrastructure/vacancy-contestations-api";
import ContestacoesPage from "../page";

const ITEM = {
  id: "c1",
  vacancyId: "v1",
  contractorUserId: "u1",
  reason: "LEFT_EARLY",
  reasonLabel: "O freelancer saiu antes do fim",
  note: "Saiu duas horas antes do combinado.",
  status: "OPEN" as const,
  serviceEndedAt: "2026-11-24T21:00:00.000Z",
  windowHours: 48,
  createdAt: "2026-11-25T13:00:00.000Z",
  assignedAdminId: null,
  assignedAt: null,
  closedAt: null,
  closeNote: null,
  vacancy: {
    title: "Garçom",
    date: "2026-11-24T00:00:00.000Z",
    startTime: "2026-11-24T15:00:00.000Z",
    endTime: "2026-11-24T21:00:00.000Z",
    companyName: "Casa do Zé",
    contactName: "Zé",
    contactPhone: "11999990000",
  },
};

afterEach(cleanup);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ContestacoesPage />
    </QueryClientProvider>,
  );
}

describe("Contestações da empresa (B6, D1)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("chave desligada (404 FEATURE_DISABLED): avisa, sem tela de erro", async () => {
    const err = new AxiosError("x", "404", undefined, undefined, {
      status: 404,
      statusText: "",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { error: { code: "FEATURE_DISABLED", message: "off" } },
    } as never);
    vi.mocked(api.listContestations).mockRejectedValue(err);
    renderPage();
    expect(await screen.findByText("A contestação da empresa ainda não está ligada.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("lista vazia diz que não há contestação aberta", async () => {
    vi.mocked(api.listContestations).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Nenhuma contestação aberta.")).toBeInTheDocument();
  });

  it("lista, abre, e a nota é obrigatória para marcar como resolvida", async () => {
    vi.mocked(api.listContestations).mockResolvedValue([ITEM]);
    vi.mocked(api.closeContestation).mockResolvedValue({ ...ITEM, status: "CLOSED" });
    renderPage();
    expect(await screen.findByText("Garçom, Casa do Zé")).toBeInTheDocument();
    expect(screen.getByTestId("contestation-count")).toHaveTextContent('1 contestação em "Abertas"');
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    const dialog = await screen.findByRole("dialog", { name: "Contestação da empresa" });
    expect(dialog).toHaveTextContent("Saiu duas horas antes do combinado.");
    expect(dialog).toHaveTextContent("prazo de 48 horas depois do fim do serviço");
    expect(dialog).toHaveTextContent("Contestar não muda o pagamento do freelancer");
    // a lista rola dentro do diálogo
    expect(dialog.querySelector(".max-h-\\[55vh\\].overflow-y-auto")).not.toBeNull();
    const resolve = screen.getByRole("button", { name: "Marcar como resolvida" });
    expect(resolve).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Nota para marcar como resolvida/), {
      target: { value: "Conferi com as duas partes." },
    });
    expect(resolve).toBeEnabled();
    fireEvent.click(resolve);
    await waitFor(() =>
      expect(api.closeContestation).toHaveBeenCalledWith("c1", "Conferi com as duas partes."),
    );
  });

  it("assumir chama a rota de assumir", async () => {
    vi.mocked(api.listContestations).mockResolvedValue([ITEM]);
    vi.mocked(api.assumeContestation).mockResolvedValue({ ...ITEM, status: "IN_PROGRESS" });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Abrir" }));
    fireEvent.click(await screen.findByRole("button", { name: "Assumir" }));
    await waitFor(() => expect(api.assumeContestation).toHaveBeenCalledWith("c1"));
  });
});

describe("Contestações, ?contestacao= (Central de casos, fatia 3c)", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => window.history.replaceState({}, "", "/"));
  const at = (search: string) => {
    window.history.replaceState({}, "", `/contestacoes${search}`);
    renderPage();
  };

  it("abre a janela daquela contestação, e fechada não reabre", async () => {
    vi.mocked(api.listContestations).mockResolvedValue([ITEM]);
    at("?contestacao=c1");
    const dialog = await screen.findByRole("dialog", { name: "Contestação da empresa" });
    expect(dialog).toHaveTextContent("Saiu duas horas antes do combinado.");
    expect(api.listContestations).toHaveBeenCalledWith("open");
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("a que não está nas abertas: diz que já foi fechada", async () => {
    vi.mocked(api.listContestations).mockResolvedValue([ITEM]);
    at("?contestacao=c-outra");
    expect(await screen.findByText("Esta contestação já foi fechada.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Todas" }));
    expect(screen.queryByText("Esta contestação já foi fechada.")).toBeNull();
  });

  it("sem o parâmetro, nenhuma janela e nenhum aviso", async () => {
    vi.mocked(api.listContestations).mockResolvedValue([ITEM]);
    at("");
    expect(await screen.findByText("Garçom, Casa do Zé")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Esta contestação já foi fechada.")).toBeNull();
  });
});
