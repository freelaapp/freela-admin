import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ exportRecords: vi.fn(), listLegalHolds: vi.fn() }));
const dl = vi.hoisted(() => ({ downloadBlob: vi.fn() }));

const lists = vi.hoisted(() => ({ options: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => ({ getContractorOptions: lists.options }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/admin/infrastructure/hiring-record-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/hiring-record-api")>()),
  exportRecords: api.exportRecords,
  listLegalHolds: api.listLegalHolds,
}));
vi.mock("@/lib/download-blob", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/download-blob")>()),
  downloadBlob: dl.downloadBlob,
}));

import { ExportRecordsDialog } from "./export-records-dialog";

function apiError(status: number, data: unknown) {
  return new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  });
}

function renderIt(props: Partial<React.ComponentProps<typeof ExportRecordsDialog>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ExportRecordsDialog
        open
        onOpenChange={() => {}}
        subject={{ kind: "provider", providerGlobalId: "pg-1" }}
        subjectName="Maria Souza"
        filterOptions={[{ id: "ctr-1", name: "Bar do Zé" }]}
        {...props}
      />
    </QueryClientProvider>,
  );
}

const fill = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("ExportRecordsDialog (A5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listLegalHolds.mockResolvedValue([]);
    api.exportRecords.mockResolvedValue({
      blob: new Blob(["x"]),
      filename: "registros-freelancer-2026-01-01-a-2026-11-24.csv",
    });
  });

  it("sem opções prontas, a empresa é procurada no banco e vai como contractorId", async () => {
    lists.options.mockResolvedValue({
      data: [{ id: "ctr-9", userId: "u-9", name: "Café Modelo", contactName: null, city: null, uf: null }],
      hasMore: false,
    });
    renderIt({ filterOptions: undefined, initialFrom: "2026-01-01", initialTo: "2026-11-24" });
    fireEvent.focus(screen.getByRole("combobox", { name: "Só com a empresa (opcional)" }));
    fireEvent.click(await screen.findByRole("option", { name: "Café Modelo" }));
    fill("Por que você precisa deste arquivo?", "Pedido do advogado");
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    await waitFor(() =>
      expect(api.exportRecords).toHaveBeenCalledWith(
        { kind: "provider", providerGlobalId: "pg-1" },
        expect.objectContaining({ contractorId: "ctr-9" }),
      ),
    );
  });

  it("a lista de empresas falhando não trava a exportação (o filtro é opcional)", async () => {
    lists.options.mockRejectedValue(new Error("fora"));
    renderIt({ filterOptions: undefined, initialFrom: "2026-01-01", initialTo: "2026-11-24" });
    fill("Por que você precisa deste arquivo?", "Pedido do advogado");
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    await waitFor(() => expect(api.exportRecords).toHaveBeenCalled());
  });

  it("período obrigatório", async () => {
    renderIt();
    fill("Por que você precisa deste arquivo?", "Pedido do advogado no processo");
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    expect(await screen.findByText("Escolha a data de início.")).toBeInTheDocument();
    expect(screen.getByText("Escolha a data de fim.")).toBeInTheDocument();
    expect(api.exportRecords).not.toHaveBeenCalled();
  });

  it("motivo com 9 letras bloqueia; com 10 passa e manda o motivo no corpo", async () => {
    renderIt({ initialFrom: "2026-01-01", initialTo: "2026-11-24" });
    fill("Por que você precisa deste arquivo?", "123456789");
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    expect(
      await screen.findByText("Escreva o motivo com 10 letras ou mais, ou escolha uma retenção aberta."),
    ).toBeInTheDocument();
    expect(api.exportRecords).not.toHaveBeenCalled();

    fill("Por que você precisa deste arquivo?", "1234567890");
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    await waitFor(() => expect(api.exportRecords).toHaveBeenCalled());
    expect(api.exportRecords).toHaveBeenCalledWith(
      { kind: "provider", providerGlobalId: "pg-1" },
      expect.objectContaining({ from: "2026-01-01", to: "2026-11-24", reason: "1234567890", legalHoldId: null }),
    );
  });

  it("a retenção escolhida dispensa o motivo", async () => {
    api.listLegalHolds.mockResolvedValue([
      {
        id: "hold-1",
        kind: "LAWSUIT",
        reference: "0001234-56.2027.5.15.0001",
        reason: "Reclamação trabalhista",
        createdAt: "2027-03-10T12:00:00.000Z",
        createdByName: "Ana Lima",
        closedAt: null,
        version: 1,
      },
    ]);
    renderIt({ initialFrom: "2026-01-01", initialTo: "2026-11-24" });
    const select = await screen.findByLabelText("Retenção por processo aberta (opcional)");
    fireEvent.change(select, { target: { value: "hold-1" } });
    expect(screen.queryByLabelText("Por que você precisa deste arquivo?")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    await waitFor(() =>
      expect(api.exportRecords).toHaveBeenCalledWith(
        { kind: "provider", providerGlobalId: "pg-1" },
        expect.objectContaining({ legalHoldId: "hold-1", reason: null }),
      ),
    );
  });

  it("o 422 mostra o número de vagas", async () => {
    api.exportRecords.mockRejectedValue(
      apiError(422, {
        error: { code: "RECORDS_EXPORT_TOO_LARGE", message: "x", details: { vacancies: 612, max: 500 } },
      }),
    );
    // Período longo, mas dentro dos 6 anos: o teto de vagas é da API, não da validação local.
    renderIt({ initialFrom: "2021-01-01", initialTo: "2026-11-24" });
    fill("Por que você precisa deste arquivo?", "Pedido do advogado");
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    expect(
      await screen.findByText("Arquivo grande demais (612 vagas). Escolha um período menor (até 500 vagas)."),
    ).toBeInTheDocument();
  });

  it("o arquivo baixa com o nome que a API mandou", async () => {
    renderIt({ initialFrom: "2026-01-01", initialTo: "2026-11-24" });
    fill("Por que você precisa deste arquivo?", "Pedido do advogado");
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    await waitFor(() => expect(dl.downloadBlob).toHaveBeenCalled());
    expect(dl.downloadBlob.mock.calls[0][1]).toBe("registros-freelancer-2026-01-01-a-2026-11-24.csv");
  });

  it("'Só com a empresa' vai como contractorId na rota do freelancer", async () => {
    renderIt({ initialFrom: "2026-01-01", initialTo: "2026-11-24" });
    fill("Só com a empresa (opcional)", "ctr-1");
    fill("Por que você precisa deste arquivo?", "Pedido do advogado");
    fireEvent.click(screen.getByRole("button", { name: "Baixar arquivo" }));
    await waitFor(() =>
      expect(api.exportRecords).toHaveBeenCalledWith(
        { kind: "provider", providerGlobalId: "pg-1" },
        expect.objectContaining({ contractorId: "ctr-1" }),
      ),
    );
  });

  it("não fala em 'segundo plano' (o arquivo é síncrono, Q13)", () => {
    renderIt();
    expect(screen.queryByText(/segundo plano/i)).not.toBeInTheDocument();
  });
});
