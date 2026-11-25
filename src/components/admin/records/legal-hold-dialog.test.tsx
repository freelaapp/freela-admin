import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ isSuperAdmin: true }));
const api = vi.hoisted(() => ({ createLegalHold: vi.fn(), closeLegalHold: vi.fn(), listLegalHolds: vi.fn() }));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ isSuperAdmin: auth.isSuperAdmin }),
}));
vi.mock("@/modules/admin/infrastructure/hiring-record-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/hiring-record-api")>()),
  createLegalHold: api.createLegalHold,
  closeLegalHold: api.closeLegalHold,
  listLegalHolds: api.listLegalHolds,
}));

import { LegalHoldDialog, LegalHoldsPanel } from "./legal-hold-dialog";

function apiError(status: number, code: string) {
  return new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message: "x" } },
  });
}

const hold = {
  id: "hold-1",
  subjectType: "VACANCY",
  subjectId: "vac-1",
  kind: "LAWSUIT",
  reference: "0001234-56.2027.5.15.0001",
  reason: "Reclamação trabalhista da Maria",
  createdAt: "2027-03-10T15:00:00.000Z",
  createdByName: "Ana Lima",
  closedAt: null,
  closedByName: null,
  closeReason: null,
  version: 1,
};

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("retenção por processo (A6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.isSuperAdmin = true;
    api.listLegalHolds.mockResolvedValue([]);
  });

  it("motivo com 9 letras bloqueia; com 10 abre a retenção", async () => {
    api.createLegalHold.mockResolvedValue(hold);
    wrap(<LegalHoldDialog open onOpenChange={() => {}} subjectType="VACANCY" subjectId="vac-1" />);
    fireEvent.change(screen.getByLabelText("Número ou referência"), { target: { value: "0001234" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "123456789" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Escreva o motivo com 10 letras ou mais.")).toBeInTheDocument();
    expect(api.createLegalHold).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "1234567890" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(api.createLegalHold).toHaveBeenCalledWith({
        subjectType: "VACANCY",
        subjectId: "vac-1",
        kind: "LAWSUIT",
        reference: "0001234",
        reason: "1234567890",
      }),
    );
  });

  it("só o super-admin vê o botão 'Guardar até o fim de um processo' e o 'Encerrar'", () => {
    auth.isSuperAdmin = false;
    const { unmount } = wrap(<LegalHoldsPanel subjectType="VACANCY" subjectId="vac-1" holds={[hold]} />);
    expect(screen.getByText(/Guardada por processo: 0001234-56.2027.5.15.0001 · desde 10\/03\/2027 · por Ana Lima/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar até o fim de um processo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Encerrar" })).not.toBeInTheDocument();
    unmount();

    auth.isSuperAdmin = true;
    wrap(<LegalHoldsPanel subjectType="VACANCY" subjectId="vac-1" holds={[hold]} />);
    expect(screen.getByRole("button", { name: /Guardar até o fim de um processo/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Encerrar" })).toBeInTheDocument();
  });

  it("o 409 ao encerrar mostra 'Alguém mudou esta retenção agora. Atualize a página.'", async () => {
    api.closeLegalHold.mockRejectedValue(apiError(409, "LEGAL_HOLD_CHANGED_MEANWHILE"));
    wrap(<LegalHoldsPanel subjectType="VACANCY" subjectId="vac-1" holds={[hold]} />);
    fireEvent.click(screen.getByRole("button", { name: "Encerrar" }));
    fireEvent.change(screen.getByLabelText("Motivo do encerramento"), {
      target: { value: "Processo arquivado em 10/03/2029" },
    });
    const buttons = screen.getAllByRole("button", { name: "Encerrar" });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByText("Alguém mudou esta retenção agora. Atualize a página.")).toBeInTheDocument();
    expect(api.closeLegalHold).toHaveBeenCalledWith("hold-1", {
      reason: "Processo arquivado em 10/03/2029",
      expectedVersion: 1,
    });
  });
});
