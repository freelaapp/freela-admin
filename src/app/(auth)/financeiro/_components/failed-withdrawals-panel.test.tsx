import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/modules/admin/infrastructure/held-repasses-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/infrastructure/held-repasses-api")>()),
  listFailedWithdrawals: vi.fn(),
  retryWithdrawal: vi.fn(),
  confirmWithdrawal: vi.fn(),
  previewKeyMove: vi.fn(),
  moveToNewKey: vi.fn(),
}));

import {
  confirmWithdrawal,
  listFailedWithdrawals,
  moveToNewKey,
  previewKeyMove,
  retryWithdrawal,
  type FailedWithdrawalItem,
} from "@/modules/admin/infrastructure/held-repasses-api";
import { FailedWithdrawalsPanel } from "./failed-withdrawals-panel";

const ITEMS: FailedWithdrawalItem[] = [
  {
    repasseId: "rep-1",
    vacancyId: "ab12cd34-0000-0000-0000-000000000000",
    amountInCents: 12500,
    freelancerName: "Jaqueline Ribeiro",
    failureReason: "OpenPix rejected withdraw: muitas chaves Pix que não existem",
    failedAt: "2026-10-17T22:05:00.000Z",
    movingToNewKey: false,
    withdrawalUnknown: false,
  },
  {
    repasseId: "rep-2",
    vacancyId: "ef56ab78-0000-0000-0000-000000000000",
    amountInCents: 8000,
    freelancerName: "Bianca Melo",
    failureReason: null,
    failedAt: null,
    movingToNewKey: false,
    withdrawalUnknown: false,
  },
];

function apiError(status: number, code: string): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data: { error: { code, message: code } },
  });
}

function renderPanel() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FailedWithdrawalsPanel />
    </QueryClientProvider>,
  );
}

const nbsp = (value: string | null | undefined) => (value ?? "").replace(/ /g, " ");

beforeEach(() => vi.clearAllMocks());

describe("FailedWithdrawalsPanel", () => {
  it("lista os saques parados com o total e o botão de cada um", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    renderPanel();

    expect(nbsp((await screen.findByRole("heading", { name: /2 saques parados/ })).textContent)).toBe(
      "2 saques parados · R$ 205,00",
    );
    expect(screen.getByRole("button", { name: "Reenviar saque de R$ 125,00 para Jaqueline Ribeiro" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reenviar saque de R$ 80,00 para Bianca Melo" })).toBeInTheDocument();
  });

  it("sem saque parado, o painel não aparece", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue([]);
    const { container } = renderPanel();
    await waitFor(() => expect(listFailedWithdrawals).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("API sem a rota (404): o painel não aparece", async () => {
    vi.mocked(listFailedWithdrawals).mockRejectedValue(apiError(404, "NOT_FOUND"));
    const { container } = renderPanel();
    await waitFor(() => expect(listFailedWithdrawals).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("a leitura falhou: o painel diz, não some, e tenta de novo", async () => {
    vi.mocked(listFailedWithdrawals).mockRejectedValue(apiError(403, "FORBIDDEN"));
    renderPanel();

    expect(
      await screen.findByText(
        "Não conseguimos carregar os saques parados. Isso não quer dizer que não haja nenhum.",
      ),
    ).toBeInTheDocument();
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { name: /2 saques parados/ })).toBeInTheDocument();
  });

  it("sem motivo gravado, diz que a Woovi não informou", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    renderPanel();

    expect(await screen.findByText(/motivo não informado pela Woovi/)).toBeInTheDocument();
  });

  it("reenvia com o motivo: só habilita com 5+ caracteres e avisa que o Pix cai em minutos", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    vi.mocked(retryWithdrawal).mockResolvedValue({
      repasseId: "rep-1",
      vacancyId: "v",
      withdrawalStatus: "PENDING",
      failureReason: null,
    });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Reenviar saque de R\$ 125,00/ }));

    const submit = screen.getByRole("button", { name: /Reenviar R\$ 125,00/ });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Por que reenviar? (obrigatório)"), {
      target: { value: "Bloqueio da Woovi liberado" },
    });
    fireEvent.click(submit);

    await waitFor(() => expect(retryWithdrawal).toHaveBeenCalledWith("rep-1", { reason: "Bloqueio da Woovi liberado" }));
    expect(retryWithdrawal).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(nbsp(toast.success.mock.calls[0][0])).toContain("Pix de Jaqueline Ribeiro cai em alguns minutos");
  });

  it("a Woovi recusou de novo: aviso para não insistir", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    vi.mocked(retryWithdrawal).mockResolvedValue({
      repasseId: "rep-1",
      vacancyId: "v",
      withdrawalStatus: "FAILED",
      failureReason: "muitas chaves",
    });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Reenviar saque de R\$ 125,00/ }));
    fireEvent.change(screen.getByLabelText("Por que reenviar? (obrigatório)"), { target: { value: "Teste de liberação" } });
    fireEvent.click(screen.getByRole("button", { name: /Reenviar R\$ 125,00/ }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(toast.warning.mock.calls[0][0]).toContain("Não insista");
  });

  it("subconta sem o valor (409): mostra o erro no diálogo e diz que nada foi enviado", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    vi.mocked(retryWithdrawal).mockRejectedValue(apiError(409, "SUBACCOUNT_BALANCE_MISSING"));
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Reenviar saque de R\$ 80,00/ }));
    fireEvent.change(screen.getByLabelText("Por que reenviar? (obrigatório)"), { target: { value: "Teste de liberação" } });
    fireEvent.click(screen.getByRole("button", { name: /Reenviar R\$ 80,00/ }));

    expect(await screen.findByText(/não tem mais este valor/)).toBeInTheDocument();
    expect(screen.getByText(/Nada foi enviado/)).toBeInTheDocument();
  });
});

describe("Levar para a chave nova", () => {
  const PREVIEW = {
    amountInCents: 12500,
    fromKeyMasked: "j***@gmal.com",
    toKeyMasked: "j***@gmail.com",
    holderName: "JAQUELINE RIBEIRO",
    holderUnavailable: false,
    bankName: "Banco X",
    toKeyRef: "ref-1",
    check: null,
  };
  const openMove = async () =>
    fireEvent.click(await screen.findByRole("button", { name: /Levar para a chave nova de R\$ 125,00/ }));

  it("mostra o titular antes, só envia com motivo e uma vez", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    vi.mocked(previewKeyMove).mockResolvedValue(PREVIEW);
    vi.mocked(moveToNewKey).mockResolvedValue({ repasseId: "rep-1", vacancyId: "v", withdrawalStatus: "PENDING", failureReason: null, moved: true });
    renderPanel();
    await openMove();

    expect(await screen.findByText("JAQUELINE RIBEIRO")).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: /Enviar R\$ 125,00/ });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Por que levar/), { target: { value: "Chave corrigida" } });
    fireEvent.click(submit);
    fireEvent.click(submit);

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(moveToNewKey).toHaveBeenCalledTimes(1);
    expect(moveToNewKey).toHaveBeenCalledWith("rep-1", { reason: "Chave corrigida", expectedKeyRef: "ref-1" });
  });

  it("Woovi não deixa conferir o titular: só envia depois de confirmar com a pessoa", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    vi.mocked(previewKeyMove).mockResolvedValue({ ...PREVIEW, holderName: null, bankName: null, holderUnavailable: true });
    vi.mocked(moveToNewKey).mockResolvedValue({ repasseId: "rep-1", vacancyId: "v", withdrawalStatus: "PENDING", failureReason: null, moved: true });
    renderPanel();
    await openMove();

    expect(await screen.findByText(/não deixou conferir o titular/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Por que levar/), { target: { value: "Chave corrigida" } });
    const submit = screen.getByRole("button", { name: /Enviar R\$ 125,00/ });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/^Li a chave inteira/));
    fireEvent.click(submit);

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(moveToNewKey).toHaveBeenCalledWith("rep-1", {
      reason: "Chave corrigida",
      expectedKeyRef: "ref-1",
      holderConfirmedManually: true,
    });
  });

  it("chave ainda não trocada: mostra a frase da API e não deixa enviar", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    vi.mocked(previewKeyMove).mockRejectedValue(apiError(409, "KEY_NOT_CHANGED"));
    renderPanel();
    await openMove();

    expect(await screen.findByRole("alert")).toHaveTextContent("KEY_NOT_CHANGED");
    expect(screen.getByRole("button", { name: /Enviar R\$ 125,00/ })).toBeDisabled();
  });

  it("pedido sem resposta: mostra os saldos, exige a escolha e não oferece reenviar", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue([{ ...ITEMS[0], movingToNewKey: true }]);
    vi.mocked(previewKeyMove).mockResolvedValue({
      ...PREVIEW,
      holderName: null,
      check: { fromBefore: 12500, fromNow: 0, toBefore: 0, toNow: 12500 },
    });
    vi.mocked(moveToNewKey).mockResolvedValue({
      repasseId: "rep-1",
      vacancyId: "v",
      withdrawalStatus: "FAILED",
      failureReason: "limite da Woovi",
      moved: true,
    });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Conferir a mudança de R\$ 125,00/ }));

    expect(await screen.findByText(/não transfere de novo/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reenviar saque/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "Vi no extrato" } });
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/^Passou/));
    fireEvent.click(screen.getByRole("button", { name: /Pedir o Pix de R\$ 125,00/ }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(moveToNewKey).toHaveBeenCalledWith("rep-1", {
      reason: "Vi no extrato",
      expectedKeyRef: "ref-1",
      outcome: "MOVED",
    });
    expect(toast.warning.mock.calls[0][0]).toContain("já está na chave nova");
  });

  it("saque anterior sem resposta: reenviar só depois de marcar que conferiu", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue([{ ...ITEMS[0], withdrawalUnknown: true }]);
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Reenviar saque de R\$ 125,00/ }));
    fireEvent.change(screen.getByLabelText("Por que reenviar? (obrigatório)"), { target: { value: "Conferido" } });
    const submit = screen.getByRole("button", { name: /Reenviar R\$ 125,00/ });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(submit).toBeEnabled();
  });

  it("o saque saiu: exige o código E2E e o motivo, e mostra a recusa da API", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    vi.mocked(confirmWithdrawal)
      .mockRejectedValueOnce(apiError(409, "WITHDRAWAL_MISMATCH"))
      .mockResolvedValueOnce(undefined);
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "O saque de R$ 125,00 de Jaqueline Ribeiro saiu" }));

    const submit = screen.getByRole("button", { name: "Conferir e fechar" });
    const code = screen.getByLabelText("Código E2E do Pix (obrigatório)");
    const e2e = `E${"1".repeat(31)}`;
    fireEvent.change(screen.getByLabelText("Motivo (obrigatório)"), { target: { value: "Vi no extrato" } });
    fireEvent.change(code, { target: { value: "E123" } });
    expect(submit).toBeDisabled();
    fireEvent.change(code, { target: { value: ` ${e2e} ` } });
    fireEvent.click(submit);
    expect(await screen.findByText("WITHDRAWAL_MISMATCH")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();

    fireEvent.click(submit);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(confirmWithdrawal).toHaveBeenLastCalledWith("rep-1", { endToEndId: e2e, reason: "Vi no extrato" });
  });

  it("queda de rede no envio: não diz que nada foi enviado", async () => {
    vi.mocked(listFailedWithdrawals).mockResolvedValue(ITEMS);
    vi.mocked(previewKeyMove).mockResolvedValue(PREVIEW);
    vi.mocked(moveToNewKey).mockRejectedValue(new AxiosError("Network Error"));
    renderPanel();
    await openMove();
    fireEvent.change(await screen.findByLabelText(/Por que levar/), { target: { value: "Chave corrigida" } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar R\$ 125,00/ }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não conseguimos confirmar");
    expect(alert).not.toHaveTextContent("Nada foi enviado");
  });
});
