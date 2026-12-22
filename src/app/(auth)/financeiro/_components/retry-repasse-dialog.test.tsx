import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const post = vi.hoisted(() => vi.fn());
vi.mock("@/modules/admin/infrastructure/held-repasses-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/held-repasses-api")>()),
  retryRepasse: post,
}));

import { RetryRepasseDialog } from "./retry-repasse-dialog";

const onClose = vi.fn();
const TARGET = {
  vacancyId: "ab12cd34-0000-0000-0000-000000000000",
  amountInCents: 15000,
  freelancerName: "Ana Souza",
  service: "Cozinheiro(a)",
  failureReason: "status code 401",
};
const nbsp = (v: string) => v.replace(/\u00a0/g, " ");

function open() {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RetryRepasseDialog target={TARGET} onClose={onClose} />
    </QueryClientProvider>,
  );
  return screen.getByRole("button", { name: /^Pagar R\$\s150,00$/ });
}
const fill = () =>
  fireEvent.change(screen.getByLabelText("Por que pagar de novo? (obrigatório)"), {
    target: { value: "Woovi recusou antes" },
  });
function apiError(status: number, code: string) {
  const config = { headers: new AxiosHeaders() };
  const data = { error: { code, message: code } };
  return new AxiosError("falhou", String(status), config, null, { status, statusText: "", headers: {}, config, data });
}

beforeEach(() => vi.clearAllMocks());

describe("RetryRepasseDialog", () => {
  it("exige o motivo, avisa do pago por fora e só envia uma vez no clique duplo", async () => {
    post.mockResolvedValue({ vacancyId: TARGET.vacancyId, status: "COMPLETED", retried: true, failureReason: null });
    const submit = open();
    expect(submit).toBeDisabled();
    expect(screen.getByText(/já pagou Ana Souza por fora/)).toBeInTheDocument();
    fill();
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(TARGET.vacancyId, { reason: "Woovi recusou antes" });
    expect(nbsp(toast.success.mock.calls[0][0])).toContain("R$ 150,00 para Ana Souza refeito");
  });

  it.each([
    ["FAILED", true, "falhou de novo"],
    ["COMPLETED", false, "já tinha sido concluído"],
    ["CREDIT_UNKNOWN", true, "Não sabemos se o pagamento"],
    ["AWAITING_INVOICE", false, "Nada foi enviado"],
  ])("%s (enviado agora: %s) vira aviso, nunca sucesso", async (status, retried, text) => {
    post.mockResolvedValue({ vacancyId: TARGET.vacancyId, status, retried, failureReason: null });
    const submit = open();
    fill();
    fireEvent.click(submit);
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(toast.warning.mock.calls[0][0]).toContain(text);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it.each([
    [409, "REPASSE_IN_PROGRESS", /já está sendo enviado/],
    [500, "INTERNAL", /para não pagar duas vezes/],
  ])("erro %s %s fica no diálogo", async (status, code, text) => {
    post.mockRejectedValue(apiError(status, code));
    const submit = open();
    fill();
    fireEvent.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(onClose).not.toHaveBeenCalled();
  });
});
