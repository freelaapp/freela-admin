import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/admin/infrastructure/reserve-approvals-api", () => ({
  listReserveApprovals: vi.fn(),
  reserveApprovalOptions: vi.fn(),
  approveReserveRequest: vi.fn(),
}));

import { listReserveApprovals } from "@/modules/admin/infrastructure/reserve-approvals-api";
import { brt } from "@/modules/admin/application/support-queue.test-fixtures";
import { SupportAuthorizationDialog } from "../_components/support-authorization-dialog";

/**
 * F2.1 (brecha F2-R7): o diálogo "quem da empresa autorizou" do "Escolher suplentes no lugar da
 * empresa" e do "Chamar suplente" do Admin. Os mesmos campos do "Aprovar em nome da empresa".
 */
const VIEW = {
  requests: [],
  policy: null,
  authorizers: [
    { userId: "u1", name: "Carla Mendes", role: "OWNER" },
    { userId: "u2", name: "João Lima", role: "STORE_MEMBER" },
  ],
};

function apiError(status: number, code: string, message: string, extra: object = {}) {
  return new AxiosError(message, "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message, ...extra } },
  });
}

function renderDialog(onConfirm = vi.fn().mockResolvedValue(undefined), onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <SupportAuthorizationDialog
        vacancyId="v1"
        title="Chamar Bia em nome da empresa?"
        facts={["Bia entrou na lista pelo suporte."]}
        done="chamada feita"
        confirmLabel="Chamar Bia"
        onConfirm={onConfirm}
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
  return { onConfirm, onClose };
}

async function fill({ who = "Carla Mendes", how = "Ligação", note = "Carla autorizou chamar a Bia" } = {}) {
  fireEvent.click(await screen.findByRole("radio", { name: who }));
  fireEvent.click(screen.getByRole("radio", { name: how }));
  fireEvent.change(screen.getByLabelText(/O que a pessoa disse/), { target: { value: note } });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: brt("2026-11-25T14:40:00") });
  vi.mocked(listReserveApprovals).mockResolvedValue(VIEW as never);
});
afterEach(() => vi.useRealTimers());

describe("SupportAuthorizationDialog (F2.1)", () => {
  it("mostra o título, os 4 campos do 'Aprovar em nome', o que acontece e a ajuda (sem 'Ninguém atendeu')", async () => {
    renderDialog();
    expect(screen.getByText("Chamar Bia em nome da empresa?")).toBeInTheDocument();
    expect(await screen.findByRole("radio", { name: "Carla Mendes" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "João Lima" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Outra pessoa" })).toBeInTheDocument();
    expect(screen.getByText("Quem da empresa autorizou? *")).toBeInTheDocument();
    expect(screen.getByText("Como? *")).toBeInTheDocument();
    expect(screen.getByLabelText("Horário da conversa")).toBeInTheDocument();
    expect(screen.getByLabelText(/O que a pessoa disse/)).toBeInTheDocument();
    expect(screen.getByText("Bia entrou na lista pelo suporte.")).toBeInTheDocument();
    expect(
      screen.getByText("Fica registrado: chamada feita por você em nome de quem autorizou."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Só confirme se alguém da empresa autorizou/)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Ninguém atendeu/ })).not.toBeInTheDocument();
  });

  it("só habilita confirmar com quem autorizou, como e o que a pessoa disse (5 letras)", async () => {
    renderDialog();
    const confirm = screen.getByRole("button", { name: "Chamar Bia" });
    expect(confirm).toBeDisabled();
    await fill({ note: "ok" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/O que a pessoa disse/), {
      target: { value: "Carla autorizou" },
    });
    expect(confirm).toBeEnabled();
  });

  it("confirma: manda os mesmos campos do 'Aprovar em nome' e fecha", async () => {
    const { onConfirm, onClose } = renderDialog();
    await fill();
    fireEvent.change(screen.getByLabelText("Horário da conversa"), { target: { value: "14:35" } });
    expect(
      screen.getByText("Fica registrado: chamada feita por você em nome de Carla, por ligação 14h35."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({
      authorizedByUserId: "u1",
      authorizedByName: null,
      channel: "CALL",
      authorizedAt: brt("2026-11-25T14:35:00").toISOString(),
      note: "Carla autorizou chamar a Bia",
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("'Outra pessoa': manda só o nome, sem userId; horário em branco vale agora (nulo)", async () => {
    const { onConfirm } = renderDialog();
    await fill({ who: "Outra pessoa", how: "WhatsApp" });
    fireEvent.change(screen.getByLabelText("Nome de quem autorizou"), {
      target: { value: "Rita Souza" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      authorizedByUserId: null,
      authorizedByName: "Rita Souza",
      channel: "WHATSAPP",
      authorizedAt: null,
    });
  });

  it("422 com `fields`: o erro aparece junto do campo, o diálogo fica aberto e o digitado continua", async () => {
    const onConfirm = vi.fn().mockRejectedValue(
      apiError(422, "APPROVAL_CONTACT_TIME_INVALID", "x", {
        fields: { authorizedAt: "Use um horário das últimas 24 horas, até agora." },
      }),
    );
    const { onClose } = renderDialog(onConfirm);
    await fill();
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));
    expect(
      await screen.findByText("Use um horário das últimas 24 horas, até agora."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/O que a pessoa disse/)).toHaveValue("Carla autorizou chamar a Bia");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("outro erro da API: mostra a mensagem dela; sem mensagem, a genérica", async () => {
    const onConfirm = vi
      .fn()
      .mockRejectedValueOnce(
        apiError(409, "RESERVES_CHANGED_MEANWHILE", "A lista de suplentes mudou agora há pouco."),
      )
      .mockRejectedValueOnce(new Error("rede"));
    renderDialog(onConfirm);
    await fill();
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));
    expect(await screen.findByText("A lista de suplentes mudou agora há pouco.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chamar Bia" }));
    expect(
      await screen.findByText(
        "Não foi possível concluir. O que você digitou continua aqui. Tente de novo.",
      ),
    ).toBeInTheDocument();
  });

  it("sem a lista da empresa (erro ao carregar): avisa e deixa usar 'Outra pessoa'", async () => {
    vi.mocked(listReserveApprovals).mockRejectedValue(new Error("404"));
    renderDialog();
    expect(
      await screen.findByText(/Não foi possível carregar as pessoas da empresa/),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Outra pessoa" })).toBeInTheDocument();
  });

  it("o corpo rola e o rodapé fica à vista, com ou sem o teclado do celular", () => {
    renderDialog();
    expect(screen.getByTestId("support-authorization-body")).toHaveClass(
      "min-h-0",
      "flex-1",
      "overflow-y-auto",
    );
    expect(screen.getByRole("dialog").className).toContain(
      "max-h-[calc(var(--dialog-h,100dvh)-1.5rem)]",
    );
  });

  it("o botão desligado diz o que falta", () => {
    renderDialog();
    const missing = "Falta dizer: quem autorizou, como, o que a pessoa disse.";
    expect(screen.getByText(missing)).toBeInTheDocument();
    const off = screen.getAllByRole("button").filter((b) => (b as HTMLButtonElement).disabled);
    expect(off).toHaveLength(1);
    expect(off[0]).toHaveAccessibleDescription(missing);
  });
});
