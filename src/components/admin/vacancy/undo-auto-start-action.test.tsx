import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/vacancy-ops-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/vacancy-ops-api")>()),
  undoAutoStart: vi.fn(),
}));

import { toast } from "sonner";
import { opsCom } from "@/modules/admin/application/vacancy-ops.test-fixtures";
import type { OpsContext } from "@/modules/admin/application/vacancy-operations-presentation";
import { undoAutoStart, type VacancyOperations } from "@/modules/admin/infrastructure/vacancy-ops-api";
import { UndoAutoStartAction } from "./undo-auto-start-action";

/**
 * Residual API-6 (lote da reunião de 30/11): o suporte desfaz o início automático pela localização
 * (`POST /v1/bars-restaurants/admin/vacancies/:id/auto-start/undo`, permissão JOBS).
 */

const brt = (hhmm: string) => new Date(`2026-11-29T${hhmm}:00-03:00`);
const iso = (hhmm: string) => brt(hhmm).toISOString();

const operations: VacancyOperations = {
  ...opsCom({ presence: null }),
  vacancyId: "vac-1",
  jobId: "job-1",
  shift: { startTime: iso("18:00"), endTime: iso("23:00"), relation: "DURING" },
  principal: {
    candidacyId: "cand-ana",
    providerId: "p-ana",
    userId: "u-ana",
    name: "Ana Souza",
    phone: null,
    confirmedAt: null,
    prestart: null,
  },
  contractor: { name: "Coco Bambu", contactPhone: null },
  arrivalSignal: { text: "Chegou às 17h52, a 80 m (app)", status: "INSIDE", capturedAt: iso("17:52") },
  start: {
    startedAt: iso("18:15"),
    startedBy: "SYSTEM_GEO",
    locationStatus: null,
    distanceMeters: null,
    autoStart: { at: iso("18:15"), distanceMeters: 80, undoneAt: null, undoneByUserId: null },
  },
  attendanceDetail: null,
  reserves: [],
};

const ctx: OpsContext = {
  now: brt("18:30"),
  shift: { startTime: iso("18:00"), endTime: iso("23:00") },
  nome: "Ana Souza",
  ops: operations,
  operations,
  confirmedAt: null,
  reviewHref: "/verificacao-servicos?job=job-1",
};

/** O corpo como o `HttpExceptionFilter` da API manda: `{ error: { code, message } }`. */
function apiError(status: number, code: string, message: string | null = null): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data: { error: { code, message } },
  });
}

function renderAction() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  render(
    <QueryClientProvider client={qc}>
      <UndoAutoStartAction vacancyId="vac-1" ctx={ctx} />
    </QueryClientProvider>,
  );
  return { invalidate };
}

const abrir = () => fireEvent.click(screen.getByRole("button", { name: "Desfazer início automático" }));
const dialogo = () => screen.getByRole("alertdialog");

beforeEach(() => vi.clearAllMocks());

describe("Desfazer início automático (residual API-6)", () => {
  it("abre a confirmação com a prova do início e o que acontece; 'Voltar' fecha sem chamar a API", () => {
    renderAction();
    abrir();
    const d = dialogo();
    expect(within(d).getByRole("heading", { name: "Desfazer o início automático de Ana?" })).toBeInTheDocument();
    expect(d).toHaveTextContent("O sistema iniciou o serviço às 18h15 pela localização do app de Ana (o app marcou a chegada às 17h52).");
    expect(d).toHaveTextContent("Ao confirmar:");
    expect(d).toHaveTextContent("o serviço volta a agendado (o início das 18h15 é desfeito);");
    expect(d).toHaveTextContent('segue o caminho do "Não chegou": registramos uma falta para Ana, que pode contestar;');
    expect(d).toHaveTextContent("Fica registrado que o suporte desfez (o seu usuário).");
    fireEvent.click(within(d).getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(undoAutoStart).not.toHaveBeenCalled();
  });

  it("confirmar: chama a rota uma vez, avisa o que aconteceu, fecha e relê a vaga", async () => {
    vi.mocked(undoAutoStart).mockResolvedValue({
      outcome: "UNDONE_NOT_ARRIVED",
      consequence: { kind: "CALLED", reserveFirstName: "João", position: 1, expiresAt: iso("18:55") },
      reportedAt: iso("18:30"),
    });
    const { invalidate } = renderAction();
    abrir();
    const confirmar = within(dialogo()).getByRole("button", { name: "Confirmar: desfazer o início" });
    fireEvent.click(confirmar);
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Início desfeito. Registramos que Ana não chegou e chamamos João (suplente 1), que tem até 18h55 para aceitar.",
      ),
    );
    expect(undoAutoStart).toHaveBeenCalledTimes(1);
    expect(undoAutoStart).toHaveBeenCalledWith("vac-1");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const keys = invalidate.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(keys).toEqual(
      expect.arrayContaining([
        JSON.stringify(["admin", "vacancy-operations", "vac-1"]),
        JSON.stringify(["admin", "vacancies"]),
        JSON.stringify(["admin", "vacancy-candidacies", "vac-1"]),
        JSON.stringify(["admin", "vacancy-reserves", "vac-1"]),
      ]),
    );
  });

  it("409 (a vaga mudou): aviso do suporte, fecha e relê a vaga (também no erro)", async () => {
    vi.mocked(undoAutoStart).mockRejectedValue(apiError(409, "NOT_HERE_REPLACED", "A vaga mudou enquanto você respondia."));
    const { invalidate } = renderAction();
    abrir();
    fireEvent.click(within(dialogo()).getByRole("button", { name: "Confirmar: desfazer o início" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("A vaga mudou: outra pessoa é a titular agora. Veja como ela está."),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin", "vacancy-operations", "vac-1"] });
    expect(screen.getByRole("button", { name: "Desfazer início automático" })).toBeInTheDocument();
  });

  it("API sem a rota (404 NOT_FOUND do filtro global): o botão sai e fica a explicação", async () => {
    vi.mocked(undoAutoStart).mockRejectedValue(
      apiError(404, "NOT_FOUND", "Cannot POST /v1/bars-restaurants/admin/vacancies/vac-1/auto-start/undo"),
    );
    renderAction();
    abrir();
    fireEvent.click(within(dialogo()).getByRole("button", { name: "Confirmar: desfazer o início" }));
    await waitFor(() =>
      expect(screen.getByText("Esta versão da API ainda não tem o desfazer do início automático.")).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "Desfazer início automático" })).toBeNull();
  });

  it("chave do início automático desligada (404 FEATURE_DISABLED): o botão sai e fica a explicação", async () => {
    vi.mocked(undoAutoStart).mockRejectedValue(apiError(404, "FEATURE_DISABLED", "Recurso indisponível."));
    renderAction();
    abrir();
    fireEvent.click(within(dialogo()).getByRole("button", { name: "Confirmar: desfazer o início" }));
    await waitFor(() =>
      expect(screen.getByText("O desfazer do início automático está desligado agora.")).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "Desfazer início automático" })).toBeNull();
  });

  it("sem conexão: o erro fica no diálogo, que continua aberto para tentar de novo", async () => {
    vi.mocked(undoAutoStart).mockRejectedValueOnce(new Error("Network Error"));
    renderAction();
    abrir();
    fireEvent.click(within(dialogo()).getByRole("button", { name: "Confirmar: desfazer o início" }));
    expect(await within(dialogo()).findByRole("alert")).toHaveTextContent(
      "Não foi possível desfazer agora. Verifique a conexão e tente de novo.",
    );
    expect(within(dialogo()).getByRole("button", { name: "Confirmar: desfazer o início" })).toBeEnabled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
