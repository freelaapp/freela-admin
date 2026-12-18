import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/modules/admin/infrastructure/admin-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/admin-api")>()),
  adminConfirmPrestartByPhone: vi.fn(),
}));

import { toast } from "sonner";
import { adminConfirmPrestartByPhone } from "@/modules/admin/infrastructure/admin-api";
import { SupportCaseCard, type SupportCaseDialog } from "../_components/support-case-card";
import { PrestartKeepDialog } from "../_components/prestart-keep-dialog";
import { brt, prestartNoReplyCaseItem } from "@/modules/admin/application/support-queue.test-fixtures";
import type { SupportCaseItem } from "@/modules/admin/infrastructure/support-cases-api";

/**
 * Pedido do Diego (17/12/2026): o cartão "Não respondeu à confirmação do dia" na Fila do suporte —
 * o resumo, "Ligar", "Manter o freelancer" (só abre a confirmação; nada é enviado no cartão),
 * "Ações da vaga" para chamar o suplente, e a confirmação que usa o "Confirmar por telefone".
 */

function renderCard(item: SupportCaseItem) {
  const onOpenDialog = vi.fn<(d: SupportCaseDialog) => void>();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <SupportCaseCard
        item={item}
        now={brt("2026-11-07T15:10:00")}
        cutoffLabel="16h30"
        myAdminId="adm-1"
        assuming={false}
        onAssume={vi.fn()}
        onOpenDialog={onOpenDialog}
      />
    </QueryClientProvider>,
  );
  return { onOpenDialog };
}

function renderDialog(item: SupportCaseItem = prestartNoReplyCaseItem()) {
  const onClose = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  render(
    <QueryClientProvider client={qc}>
      <PrestartKeepDialog item={item} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose, invalidate };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("cartão da Fila: Não respondeu à confirmação do dia", () => {
  it("resumo, Ligar, Manter, Ações da vaga e Fechar caso; sem as mensagens prontas de resgate", () => {
    renderCard(prestartNoReplyCaseItem());
    expect(screen.getByText("Não respondeu à confirmação do dia")).toBeInTheDocument();
    expect(screen.getByTestId("confirmacao-dia-resumo")).toHaveTextContent(
      "Ana Souza não respondeu à confirmação do dia (prazo hoje às 15h) e continua na vaga.",
    );
    expect(screen.getByRole("link", { name: /Ligar para Ana/ })).toHaveAttribute(
      "href",
      "tel:5511977776666",
    );
    expect(screen.getByRole("button", { name: /Manter o freelancer/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ações da vaga/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fechar caso" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mensagens prontas/ })).toBeNull();
  });

  it("Manter só abre a confirmação: nada é enviado pelo cartão", () => {
    const { onOpenDialog } = renderCard(prestartNoReplyCaseItem());
    fireEvent.click(screen.getByRole("button", { name: /Manter o freelancer/ }));
    expect(onOpenDialog).toHaveBeenCalledWith("prestart-keep");
    expect(adminConfirmPrestartByPhone).not.toHaveBeenCalled();
  });

  it("já confirmou: sem Manter; o cartão diz que fecha sozinho", () => {
    renderCard(prestartNoReplyCaseItem({}, { checkStatus: "CONFIRMED" }));
    expect(screen.queryByRole("button", { name: /Manter o freelancer/ })).toBeNull();
    expect(screen.getByText(/O caso fecha sozinho em até 1 minuto/)).toBeInTheDocument();
  });

  it("outros motivos continuam com as mensagens prontas", () => {
    renderCard(prestartNoReplyCaseItem({ reason: "ALL_FAILED", prestartNoReply: undefined }));
    expect(screen.getByRole("button", { name: /Mensagens prontas/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Manter o freelancer/ })).toBeNull();
    expect(screen.queryByTestId("confirmacao-dia-resumo")).toBeNull();
  });
});

describe("confirmação de Manter o freelancer", () => {
  it("diz o que acontece e confirma pela candidatura; recarrega a Fila", async () => {
    vi.mocked(adminConfirmPrestartByPhone).mockResolvedValue({ status: "confirmed", late: true });
    const { onClose, invalidate } = renderDialog();
    expect(screen.getByText("Manter Ana na vaga?")).toBeInTheDocument();
    expect(screen.getByText(/só depois de falar com Ana/)).toBeInTheDocument();
    expect(screen.getByText("A empresa recebe o aviso de que Ana confirmou.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar: Ana vai" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(adminConfirmPrestartByPhone).toHaveBeenCalledWith("cand-ana");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin", "support-cases"] });
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/A empresa foi avisada/));
  });

  it("erro da API aparece no diálogo, em português, e ele não fecha", async () => {
    vi.mocked(adminConfirmPrestartByPhone).mockRejectedValue(
      new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 409,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { error: { code: "PRESTART_NOT_PENDING", message: "A confirmação não está mais aberta." } },
      }),
    );
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar: Ana vai" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A confirmação não está mais aberta.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("caso que já não pede a decisão: botão desligado", () => {
    renderDialog(prestartNoReplyCaseItem({}, { checkStatus: "CONFIRMED" }));
    expect(screen.getByRole("button", { name: /Confirmar:/ })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/já não pede essa decisão/);
  });
});
